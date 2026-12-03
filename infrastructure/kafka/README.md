# Apache Kafka Infrastructure Plan (KRaft Mode)

NEXUS LMIS uses `apache/kafka:3.8.1` in single-node KRaft mode (`broker,controller`) without ZooKeeper.

## Planned Topics (Ingestion Phase)
- `lmis.jobs.raw` — Raw job posting events
- `lmis.jobs.clean` — Validated, normalised job demand events
- `lmis.training.raw` — Raw training capacity & certified candidate feeds
- `lmis.training.clean` — Validated, normalised training supply events
- `lmis.ingestion.dlt` — Dead-letter topic for malformed/unrecoverable payloads after retries
