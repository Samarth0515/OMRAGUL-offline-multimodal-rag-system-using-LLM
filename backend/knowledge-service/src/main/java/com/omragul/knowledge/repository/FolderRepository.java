package com.omragul.knowledge.repository;

import com.omragul.knowledge.entity.Folder;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface FolderRepository extends JpaRepository<Folder, UUID> {
}