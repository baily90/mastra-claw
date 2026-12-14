const SERVER_URL = process.env.SERVER_URL || 'http://localhost:3001';

// 硬拦截：发消息前按估算 token 调 server 扣减，超限返回 429
export const quotaMiddleware = async (c: any, next: any) => {
  const authHeader = c.req.header('Authorization') || '';
  if (!authHeader) return next(); // 无鉴权请求交给 Mastra auth 处理

  // 估算 token：从「克隆」的 body 读 messages，绝不消费原 body（否则下游 handler 会 500）
  let tokens = 1500;
  try {
    const body = await c.req.raw.clone().json().catch(() => ({}));
    const chars = JSON.stringify(body?.messages || []).length;
    tokens = Math.ceil(chars / 4) + 1000; // 输入估算 + 输出预留
  } catch {
    /* 读不到 body 就用默认估算 */
  }

  try {
    const res = await fetch(SERVER_URL + '/quota/consume', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: authHeader },
      body: JSON.stringify({ tokens }),
    });
    if (res.status === 429) {
      return c.json({ error: 'QUOTA_EXCEEDED', message: '今日 token 额度已用完' }, 429);
    }
  } catch {
    // server 暂不可用时放行，避免 agent 因扣减服务挂掉而整体不可用
  }
  await next();
};
