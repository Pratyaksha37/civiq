import { Mongoose } from 'mongoose';

export class Database {
  private readonly client = new Mongoose();

  constructor() {
    this.client.set('bufferCommands', false);
  }

  get connection() {
    return this.client.connection;
  }

  async connect(uri: string): Promise<void> {
    await this.client.connect(uri, {
      serverSelectionTimeoutMS: 3000,
      connectTimeoutMS: 3000,
      socketTimeoutMS: 5000,
      maxPoolSize: 10,
      autoIndex: false,
    });
  }

  async isReady(): Promise<boolean> {
    const { connection } = this.client;
    if (connection.readyState !== 1 || !connection.db) return false;
    try {
      await connection.db.command({ ping: 1 }, { timeoutMS: 1500 });
      return true;
    } catch {
      return false;
    }
  }

  async disconnect(): Promise<void> {
    await this.client.disconnect();
  }
}
