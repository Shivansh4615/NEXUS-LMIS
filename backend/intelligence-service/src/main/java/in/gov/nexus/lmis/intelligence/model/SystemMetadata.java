package in.gov.nexus.lmis.intelligence.model;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

/**
 * Tracks metadata about intelligence datasets and forecasting runs in MongoDB.
 */
@Document(collection = "system_metadata")
public class SystemMetadata {

    @Id
    private String id;
    private String key;
    private String value;
    private Instant updatedAt;

    public SystemMetadata() {
    }

    public SystemMetadata(String key, String value, Instant updatedAt) {
        this.key = key;
        this.value = value;
        this.updatedAt = updatedAt;
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getKey() {
        return key;
    }

    public void setKey(String key) {
        this.key = key;
    }

    public String getValue() {
        return value;
    }

    public void setValue(String value) {
        this.value = value;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
