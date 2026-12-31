// Service that handles business logic for interpreter CRUD operations
import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, isValidObjectId } from 'mongoose';
import { Badge, Call, Interpreter } from './interpreter.schema';
import { randomUUID } from 'crypto';
import {
  BadgeDto,
  CallDto,
  CreateInterpreterDto,
} from './dto/create-interpreter.dto';
import { UpdateInterpreterDto } from './dto/update-interpreter.dto';
import { isDuplicateKeyError } from '../common/is-duplicate-key-error';

// Fields anyone may see. New schema fields stay private until added here.
const PUBLIC_FIELDS =
  'first_name last_name languages type is_active badges performance date_joined';

/**
 * InterpretersService provides all business logic for interpreter operations
 * Handles CRUD operations on interpreter documents
 * Manages embedded documents (calls, badges, and other nested data)
 */
@Injectable()
export class InterpretersService {
  // Constructor injecting the Mongoose model for Interpreter documents
  constructor(
    @InjectModel(Interpreter.name)
    private interpreterModel: Model<Interpreter>,
  ) {}

  // ==================== INTERPRETER DOCUMENT LOGIC ====================

  /**
   * Retrieve all interpreter documents from the database, newest first
   *
   * @param {boolean} includePrivate - True for admins; otherwise only public fields are loaded
   * @returns {Promise<Array>} Array of all interpreter documents
   */
  async findAll(includePrivate: boolean) {
    return this.interpreterModel
      .find({}, includePrivate ? undefined : PUBLIC_FIELDS)
      .sort({ date_joined: -1, _id: -1 }) // _id decides when the dates are equal
      .exec();
  }

  /**
   * Retrieve a single interpreter document by MongoDB ObjectId
   * Validates the ID format and sorts calls by newest first
   *
   * @param {string} id - MongoDB ObjectId of the interpreter
   * @param {boolean} includePrivate - True for admins; otherwise only public fields are loaded
   * @returns {Promise<Object>} Single interpreter document with sorted calls
   * @throws {BadRequestException} If ID format is invalid
   * @throws {NotFoundException} If interpreter document not found
   */
  async findOne(id: string, includePrivate: boolean) {
    // Validate that the provided ID is a valid MongoDB ObjectId format
    if (!isValidObjectId(id)) {
      throw new BadRequestException('Invalid interpreter id');
    }

    // Query the database for an interpreter with matching ID
    const interpreter = await this.interpreterModel.findOne(
      { _id: id },
      includePrivate ? undefined : PUBLIC_FIELDS,
    );

    // Throw error if no interpreter found with that ID
    if (!interpreter) {
      throw new NotFoundException('Interpreter object not found');
    }

    // Sort calls array by call_date in descending order (newest first)
    // Calls are not loaded when only public fields were requested
    interpreter.calls?.sort((a, b) => {
      return new Date(b.call_date).getTime() - new Date(a.call_date).getTime();
    });

    return interpreter;
  }

  /**
   * Create a new interpreter document
   * Generates unique interpreter_id, sets date_joined to current date
   * Any calls and badges sent with it are saved with generated ids and dates
   *
   * @param {CreateInterpreterDto} createInterpreter - Validated interpreter data
   * @returns {Promise<Object>} Newly created interpreter document
   * @throws {ConflictException} If the email is already in use
   */
  async createInterpreter(createInterpreter: CreateInterpreterDto) {
    // Prepare new interpreter object with auto-generated fields
    const newInterpreter = {
      ...createInterpreter,
      interpreter_id: randomUUID(), // Generate unique ID using UUID
      date_joined: new Date(), // Set to current date/time
      calls: (createInterpreter.calls ?? []).map((call) => this.newCall(call)),
      badges: (createInterpreter.badges ?? []).map((badge) =>
        this.newBadge(badge),
      ),
    };

    // Create and return the new interpreter document in MongoDB
    return this.interpreterModel
      .create(newInterpreter)
      .catch((error: unknown) => this.rethrowWriteError(error));
  }

  /**
   * Update an existing interpreter document
   * Prevents modification of immutable fields (interpreter_id, date_joined)
   * If calls or badges are sent they replace the stored list, but entries that
   * already exist keep their dates when the request leaves them out
   *
   * @param {string} id - MongoDB ObjectId of the interpreter to update
   * @param {UpdateInterpreterDto} updateInterpreter - Partial data to update
   * @returns {Promise<Object>} Updated interpreter document
   * @throws {NotFoundException} If interpreter document not found
   * @throws {ConflictException} If the new email is already in use
   */
  async updateInterpreter(id: string, updateInterpreter: UpdateInterpreterDto) {
    // Remove fields that should not be modified after creation
    delete updateInterpreter.interpreter_id;
    delete updateInterpreter.date_joined;

    const { calls, badges, ...changes } = updateInterpreter;
    const update: Record<string, unknown> = changes;

    if (calls || badges) {
      const stored = await this.interpreterModel
        .findById(id, 'calls badges')
        .lean()
        .exec();
      if (!stored) {
        throw new NotFoundException(
          `Interpreter document with id ${id} not found`,
        );
      }
      if (calls) update.calls = this.mergeCalls(stored.calls ?? [], calls);
      if (badges) update.badges = this.mergeBadges(stored.badges ?? [], badges);
    }

    // Update the document in MongoDB with new values and return updated document
    const updated = await this.interpreterModel
      .findByIdAndUpdate(
        id,
        { $set: update }, // Only update specified fields
        { returnDocument: 'after', runValidators: true }, // Return updated doc and run schema validators
      )
      .exec()
      .catch((error: unknown) => this.rethrowWriteError(error));

    // Throw error if interpreter not found
    if (!updated) {
      throw new NotFoundException(
        `Interpreter document with id ${id} not found`,
      );
    }

    return updated;
  }

  /**
   * Delete an interpreter document from the database
   *
   * @param {string} id - MongoDB ObjectId of the interpreter to delete
   * @returns {Promise<Object>} The deleted interpreter document
   * @throws {NotFoundException} If interpreter document not found
   */
  async deleteInterpreter(id: string) {
    // Delete the document by ID and get the deleted document back
    const deleted = await this.interpreterModel.findByIdAndDelete(id);

    // Throw error if document to delete was not found
    if (!deleted) {
      throw new NotFoundException(
        `Interpreter document with object id: ${id} not found`,
      );
    }

    return deleted;
  }

  // ==================== EMBEDDED DOCUMENT LOGIC ====================

  /**
   * Add a new call record to an interpreter's calls array
   * Generates unique call_id and sets call_date
   *
   * @param {string} id - MongoDB ObjectId of the interpreter
   * @param {CallDto} callDto - Validated call data
   * @returns {Promise<Object>} Updated interpreter document with new call added
   * @throws {NotFoundException} If interpreter document not found
   */
  async addCall(id: string, callDto: CallDto) {
    const call = this.newCall(callDto);

    // Add the call to the interpreter's calls array using MongoDB $push operator
    const updatedCallField = await this.interpreterModel.findByIdAndUpdate(
      id,
      { $push: { calls: call } }, // Push new call onto calls array
      { returnDocument: 'after', runValidators: true }, // Return updated doc and validate
    );

    // Throw error if interpreter not found
    if (!updatedCallField) {
      throw new NotFoundException(
        `Interpreter document with id ${id} not found`,
      );
    }

    return updatedCallField;
  }

  /**
   * Add a new badge to an interpreter's badges array
   * Uses the date_attained sent, or the current date if there is none
   *
   * @param {string} id - MongoDB ObjectId of the interpreter
   * @param {BadgeDto} badgeDto - Validated badge data
   * @returns {Promise<Object>} Updated interpreter document with new badge added
   * @throws {NotFoundException} If interpreter document not found
   */
  async addBadge(id: string, badgeDto: BadgeDto) {
    const badge = this.newBadge(badgeDto);

    // Add the badge to the interpreter's badges array using MongoDB $push operator
    const updatedBadgeField = await this.interpreterModel.findByIdAndUpdate(
      id,
      { $push: { badges: badge } }, // Push new badge onto badges array
      { returnDocument: 'after', runValidators: true }, // Return updated doc and validate
    );

    // Throw error if interpreter not found
    if (!updatedBadgeField) {
      throw new NotFoundException(
        `Interpreter document with id ${id} not found`,
      );
    }

    return updatedBadgeField;
  }

  // ==================== HELPERS ====================

  /**
   * Prepare a new call: always gets its own id, and today's date if none was sent
   */
  private newCall(call: CallDto) {
    return {
      ...call,
      call_id: randomUUID(),
      call_date: call.call_date ? new Date(call.call_date) : new Date(),
    };
  }

  /**
   * Prepare a new badge: gets today's date if none was sent
   */
  private newBadge(badge: BadgeDto) {
    return {
      ...badge,
      date_attained: badge.date_attained
        ? new Date(badge.date_attained)
        : new Date(),
    };
  }

  /**
   * Match edited calls to stored ones by call_id so they keep their id and date
   * Calls that do not match a stored one are treated as new
   */
  private mergeCalls(stored: Call[], edited: CallDto[]) {
    const storedById = new Map(stored.map((call) => [call.call_id, call]));

    return edited.map((call) => {
      const match = call.call_id ? storedById.get(call.call_id) : undefined;
      if (!match) return this.newCall(call);

      storedById.delete(match.call_id); // Each stored call is matched only once
      return {
        ...call,
        call_date: call.call_date ? new Date(call.call_date) : match.call_date,
      };
    });
  }

  /**
   * Match edited badges to stored ones by name so they keep their date
   * Badges have no id, so a renamed badge is treated as new
   */
  private mergeBadges(stored: Badge[], edited: BadgeDto[]) {
    const unmatched = [...stored];

    return edited.map((badge) => {
      const index = unmatched.findIndex(
        ({ badge_name }) => badge_name === badge.badge_name,
      );
      if (index === -1) return this.newBadge(badge);

      const [match] = unmatched.splice(index, 1);
      return {
        ...badge,
        date_attained: badge.date_attained
          ? new Date(badge.date_attained)
          : match.date_attained,
      };
    });
  }

  /**
   * Convert a duplicate email error into a 409 Conflict; rethrow anything else
   */
  private rethrowWriteError(error: unknown): never {
    if (isDuplicateKeyError(error)) {
      throw new ConflictException('Interpreter with this email already exists');
    }
    throw error;
  }
}
