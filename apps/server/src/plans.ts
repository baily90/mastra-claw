export const PLAN_KEYS = { free: 'free_daily_limit', pro: 'pro_daily_limit' } as const;
export const DEFAULT_PLANS = { free: 5000, pro: 100000 } as const;
export type PlanName = keyof typeof DEFAULT_PLANS;
