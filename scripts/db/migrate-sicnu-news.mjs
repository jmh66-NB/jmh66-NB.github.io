import { withAdminConnection } from './shared.mjs';

// 川师大官网 Demo 的新闻表：后台增删改、首页只读已发布内容
async function main() {
  await withAdminConnection(async (connection) => {
    await connection.query(
      `CREATE TABLE IF NOT EXISTS sicnu_news (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        title VARCHAR(160) NOT NULL,
        category VARCHAR(20) NOT NULL DEFAULT '校园新闻',
        summary VARCHAR(500) NOT NULL DEFAULT '',
        body MEDIUMTEXT NULL,
        cover_url VARCHAR(512) NULL,
        pinned TINYINT(1) NOT NULL DEFAULT 0,
        status VARCHAR(12) NOT NULL DEFAULT 'published',
        published_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        KEY idx_sicnu_news_status_published (status, published_at),
        KEY idx_sicnu_news_pinned (pinned),
        KEY idx_sicnu_news_category (category)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    const [rows] = await connection.query(
      `SELECT COUNT(*) AS n
       FROM information_schema.tables
       WHERE table_schema = DATABASE() AND table_name = 'sicnu_news'`
    );
    console.log(`sicnu_news=${Number(rows[0].n)}/1`);
    console.log('川师大官网 Demo 新闻表迁移完成');
  });
}

main().catch((error) => {
  console.error('川师大新闻表迁移失败：', error && error.message ? error.message : error);
  process.exitCode = 1;
});
