export interface EnemyDef {
  id: string;
  radius: number;
  speed: number;
  maxHp: number;
}

/**
 * 敵の種類定義。
 * 新たな敵を追加するには、このオブジェクトにエントリを追加するだけでよい。
 */
export const ENEMY_DEFS = {
  small: {
    id: 'small',
    radius: 11,
    speed: 180,
    maxHp: 80,
  },
  medium: {
    id: 'medium',
    radius: 17,
    speed: 120,
    maxHp: 320,
  },
  boss: {
    id: 'boss',
    radius: 30,
    speed: 80,
    maxHp: 1200,
  },
} satisfies Record<string, EnemyDef>;

export type EnemyKind = keyof typeof ENEMY_DEFS;
