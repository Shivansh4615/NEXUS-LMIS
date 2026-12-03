package in.gov.nexus.lmis.intelligence.service;

import in.gov.nexus.lmis.intelligence.config.AppProperties;
import in.gov.nexus.lmis.intelligence.model.HealthResponse;
import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Map;

@Service
public class HealthService {

    private final AppProperties appProperties;
    private final MongoTemplate mongoTemplate;

    public HealthService(AppProperties appProperties, MongoTemplate mongoTemplate) {
        this.appProperties = appProperties;
        this.mongoTemplate = mongoTemplate;
    }

    public HealthResponse getHealthStatus(boolean checkDb) {
        String mongoStatus = checkDb ? pingMongo() : "skipped";

        return new HealthResponse(
                "ok",
                "nexus-intelligence-service",
                appProperties.getVersion(),
                Instant.now(),
                Map.of("mongodb", mongoStatus)
        );
    }

    private String pingMongo() {
        try {
            Document result = mongoTemplate.executeCommand(new Document("ping", 1));
            Object ok = result.get("ok");
            return (ok instanceof Number num && num.intValue() == 1) ? "up" : "degraded";
        } catch (Exception ex) {
            return "unreachable";
        }
    }
}
