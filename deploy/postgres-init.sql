-- 首次初始化数据卷时执行：业务库 POSTGRES_DB 由容器自动创建，
-- 这里再建 agent 的独立库（Mastra 记忆/消息历史）。
CREATE DATABASE mastra_agent;
