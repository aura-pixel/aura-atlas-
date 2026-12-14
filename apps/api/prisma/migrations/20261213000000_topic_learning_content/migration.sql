CREATE TABLE "TopicLearningContent" (
    "topicId" TEXT NOT NULL,
    "revision" TEXT NOT NULL,
    "blocks" JSONB NOT NULL,
    CONSTRAINT "TopicLearningContent_pkey" PRIMARY KEY ("topicId"),
    CONSTRAINT "TopicLearningContent_topicId_fkey" FOREIGN KEY ("topicId")
        REFERENCES "Topic"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
