from app.config.settings import settings
from app.services.faiss_index_manager import FaissIndexManager

faiss_manager = FaissIndexManager(
    dimension=settings.embedding_dimension
)

# Retain for backward compatibility
vector_store = faiss_manager.get_or_create_index("default")
