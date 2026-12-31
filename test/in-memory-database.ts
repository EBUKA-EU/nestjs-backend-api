import { Global, Module } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { createConnection, Model, Types } from 'mongoose';

/**
 * Stands in for the MongoDB connection, so the tests need no database.
 * The real Mongoose models and queries still run; only the calls that would go
 * to the server are replaced (see storeInMemory).
 */
@Global()
@Module({
  providers: [
    {
      provide: getConnectionToken(),
      useFactory: () => {
        const connection = createConnection();
        connection.set('autoIndex', false);
        connection.set('autoCreate', false);
        return connection;
      },
    },
  ],
  exports: [getConnectionToken()],
})
export class OfflineDatabaseModule {}

type StoredRecord = Record<string, unknown> & { _id: Types.ObjectId };
type Filter = Record<string, unknown>;
type Options = {
  projection?: Record<string, number>;
  sort?: Record<string, 1 | -1>;
};
type Update = {
  $set?: Record<string, unknown>;
  $push?: Record<string, unknown>;
};

/**
 * Keeps a model's records in an array and returns it.
 * Supports only what this API uses: matching by equality, choosing fields,
 * sorting, $set, $push and unique emails.
 */
export function storeInMemory<T>(model: Model<T>): StoredRecord[] {
  const records: StoredRecord[] = [];

  const matches = (filter: Filter) => (record: StoredRecord) =>
    Object.entries(filter).every(
      ([key, value]) => String(record[key]) === String(value),
    );

  const chooseFields = (record: StoredRecord, { projection }: Options = {}) => {
    const fields = Object.entries(projection ?? {});
    if (!fields.length) return { ...record };
    const including = fields.some(([, shown]) => shown);
    return Object.fromEntries(
      Object.entries(record).filter(([key]) =>
        including ? key === '_id' || projection?.[key] : !(key in projection!),
      ),
    );
  };

  const inOrder = (sort: Options['sort'] = {}) => {
    // Dates and ids compare by their number and text values
    const comparable = (value: unknown) =>
      value instanceof Date ? value.getTime() : String(value);
    return (a: StoredRecord, b: StoredRecord) => {
      for (const [key, direction] of Object.entries(sort)) {
        const [left, right] = [comparable(a[key]), comparable(b[key])];
        if (left !== right) return left < right ? -direction : direction;
      }
      return 0;
    };
  };

  const requireUniqueEmail = (email: unknown, self?: StoredRecord) => {
    if (records.some((r) => r !== self && email && r.email === email)) {
      throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
    }
  };

  // The methods are async because the real driver returns promises
  /* eslint-disable @typescript-eslint/require-await */
  Object.assign(model.collection, {
    find: (filter: Filter, options?: Options) => ({
      toArray: async () =>
        records
          .filter(matches(filter))
          .sort(inOrder(options?.sort))
          .map((r) => chooseFields(r, options)),
    }),
    findOne: async (filter: Filter, options?: Options) => {
      const record = records.find(matches(filter));
      return record ? chooseFields(record, options) : null;
    },
    insertOne: async (record: StoredRecord) => {
      requireUniqueEmail(record.email);
      records.push(record);
      return { acknowledged: true, insertedId: record._id };
    },
    findOneAndUpdate: async (
      filter: Filter,
      update: Update,
      options?: Options,
    ) => {
      const record = records.find(matches(filter));
      if (!record) return null;
      requireUniqueEmail(update.$set?.email, record);
      Object.assign(record, update.$set);
      for (const [list, item] of Object.entries(update.$push ?? {})) {
        (record[list] as unknown[]).push(item);
      }
      return chooseFields(record, options);
    },
    findOneAndDelete: async (filter: Filter) => {
      const index = records.findIndex(matches(filter));
      return index === -1 ? null : records.splice(index, 1)[0];
    },
  });
  /* eslint-enable @typescript-eslint/require-await */

  return records;
}
