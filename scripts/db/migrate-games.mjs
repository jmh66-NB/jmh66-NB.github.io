import { withAdminConnection } from './shared.mjs';

async function main() {
  await withAdminConnection(async (connection) => {
    await connection.query(
      `CREATE TABLE IF NOT EXISTS game_stats (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id BIGINT UNSIGNED NOT NULL,
        game_key VARCHAR(32) NOT NULL,
        board_key VARCHAR(64) NOT NULL,
        metric VARCHAR(16) NOT NULL,
        best_value BIGINT UNSIGNED NOT NULL,
        updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        UNIQUE KEY uq_game_stats_user_board (user_id, board_key),
        KEY idx_game_stats_board_value (board_key, best_value),
        CONSTRAINT fk_game_stats_user
          FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    await connection.query(
      `CREATE TABLE IF NOT EXISTS game_progress (
        user_id BIGINT UNSIGNED NOT NULL,
        game_key VARCHAR(32) NOT NULL,
        state_json JSON NOT NULL,
        updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (user_id, game_key),
        CONSTRAINT fk_game_progress_user
          FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    const [tables] = await connection.query(
      `SELECT COUNT(*) AS n
       FROM information_schema.tables
       WHERE table_schema = DATABASE()
         AND table_name IN ('game_stats', 'game_progress')`
    );
    console.log(`game_tables=${Number(tables[0].n)}/2`);
    console.log('小游戏战绩与进度结构迁移完成');
  });
}

main().catch((error) => {
  console.error('小游戏结构迁移失败：', error && error.message ? error.message : error);
  process.exitCode = 1;
});
