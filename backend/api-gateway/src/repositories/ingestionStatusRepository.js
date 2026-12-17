export class InMemoryIngestionStatusRepository {
  constructor() {
    this.events = new Map();
  }

  async findEventById(eventId) {
    return this.events.get(eventId) || null;
  }
}

export class MongoIngestionStatusRepository {
  constructor(dbProvider) {
    this.dbProvider = dbProvider;
  }

  async findEventById(eventId) {
    const db = await this.dbProvider();
    return db.collection('event_processing_records').findOne(
      { eventId },
      { projection: { _id: 0 } }
    );
  }
}
