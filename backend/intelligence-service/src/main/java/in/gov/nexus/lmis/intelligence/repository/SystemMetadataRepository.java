package in.gov.nexus.lmis.intelligence.repository;

import in.gov.nexus.lmis.intelligence.model.SystemMetadata;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface SystemMetadataRepository extends MongoRepository<SystemMetadata, String> {

    Optional<SystemMetadata> findByKey(String key);
}
