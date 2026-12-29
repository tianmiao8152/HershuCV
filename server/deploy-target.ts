/** 由 nuxt.config.ts 在构建时替换为字面量 */
declare const __DEPLOY_TARGET__: 'server' | 'edgeone'

export const deployTarget = __DEPLOY_TARGET__
