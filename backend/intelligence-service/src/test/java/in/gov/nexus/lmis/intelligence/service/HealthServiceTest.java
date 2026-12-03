package in.gov.nexus.lmis.intelligence.service;

import in.gov.nexus.lmis.intelligence.config.AppProperties;
import in.gov.nexus.lmis.intelligence.model.HealthResponse;
import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.mongodb.core.MongoTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class HealthServiceTest {

    @Mock
    private MongoTemplate mongoTemplate;

    @Test
    void returnsSkippedWhenCheckDbFalse() {
        AppProperties props = new AppProperties();
        HealthService service = new HealthService(props, mongoTemplate);

        HealthResponse result = service.getHealthStatus(false);

        assertThat(result.status()).isEqualTo("ok");
        assertThat(result.service()).isEqualTo("nexus-intelligence-service");
        assertThat(result.dependencies()).containsEntry("mongodb", "skipped");
    }

    @Test
    void returnsUpWhenMongoPingSucceeds() {
        AppProperties props = new AppProperties();
        HealthService service = new HealthService(props, mongoTemplate);
        when(mongoTemplate.executeCommand(any(Document.class)))
                .thenReturn(new Document("ok", 1.0));

        HealthResponse result = service.getHealthStatus(true);

        assertThat(result.dependencies()).containsEntry("mongodb", "up");
    }

    @Test
    void returnsUnreachableWhenMongoThrows() {
        AppProperties props = new AppProperties();
        HealthService service = new HealthService(props, mongoTemplate);
        when(mongoTemplate.executeCommand(any(Document.class)))
                .thenThrow(new RuntimeException("Connection refused"));

        HealthResponse result = service.getHealthStatus(true);

        assertThat(result.dependencies()).containsEntry("mongodb", "unreachable");
    }
}
