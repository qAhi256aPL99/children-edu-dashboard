/**
 * deleteCosFiles.js
 * 紧急版权清理工具：删除指定正则匹配课程的预习资源 COS 文件
 * 
 * 配置：使用 config.json 中的 mysql 和 COS 配置
 * 默认 dry-run（仅列出文件，不删除），需指定 --execute 实际执行
 * 
 * 命令行：
 *   node deleteCosFiles.js --regex="G3[A-C]-[0-9]"              # 预览
 *   node deleteCosFiles.js --regex="G3[A-C]-[0-9]" --execute   # 执行删除
 * 
 * 参数：
 *   --regex  必选，正则表达式字符串，用于匹配 lessonname
 *   --execute 可选，若指定则实际执行删除，否则仅预览
 */

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const COS = require('cos-nodejs-sdk-v5');

// 读取配置
const config = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'config.json'), 'utf8'));
const { mysql: dbConf, COS: cosConf } = config;

// 创建 MySQL 连接池
const pool = mysql.createPool(dbConf);

// 创建 COS 实例
const cos = new COS({
    SecretId: cosConf.SecretId,
    SecretKey: cosConf.SecretKey,
});

/**
 * 批量删除 COS 文件（分批，每批最多 1000 个）
 * @param {string[]} keys - 对象键名数组
 * @param {boolean} dryRun - 是否仅模拟
 * @returns {Promise<{success: string[], failed: string[]}>}
 */
async function deleteMultipleFiles(keys, dryRun = true) {
    if (!keys || keys.length === 0) return { success: [], failed: [] };

    if (dryRun) {
        console.log(`[DRY-RUN] 将删除 ${keys.length} 个文件:`);
        keys.forEach(k => console.log(`  ${k}`));
        return { success: keys, failed: [] };
    }

    const batchSize = 1000;
    const results = { success: [], failed: [] };
    for (let i = 0; i < keys.length; i += batchSize) {
        const batch = keys.slice(i, i + batchSize);
        try {
            const data = await cos.deleteMultipleObject({
                Bucket: cosConf.Bucket,
                Region: cosConf.Region,
                Objects: batch.map(key => ({ Key: key })),
            }).promise();
            // 检查返回的错误
            if (data.Errors && data.Errors.length) {
                data.Errors.forEach(err => {
                    results.failed.push(err.Key);
                });
            }
            // 成功的为 batch 中剔除失败的
            const failedSet = new Set(results.failed);
            results.success.push(...batch.filter(k => !failedSet.has(k)));
        } catch (err) {
            console.error(`批量删除失败 (批次 ${i / batchSize + 1}):`, err);
            results.failed.push(...batch);
        }
    }
    return results;
}

/**
 * 主执行函数
 */
async function main(options = {}) {
    const { regex, execute = false } = options;
    if (!regex) {
        console.error('❌ 必须提供 --regex 参数（正则表达式）');
        console.log('示例: node deleteCosFiles.js --regex="G3[A-C]-[0-9]"');
        process.exit(1);
    }

    console.log(execute ? '开始执行 COS 文件删除...' : '🔍 DRY-RUN 模式，仅预览不删除');
    console.log(`正则表达式: ${regex}`);

    let connection;
    try {
        connection = await pool.getConnection();

        // 查询课程数据（使用参数化查询，但 REGEXP 不支持占位符，需拼接，但正则来自用户输入，需注意安全）
        // 由于 REGEXP 在 SQL 中不能使用参数化，我们只允许字母数字和特殊字符，但用户可能输入复杂正则，
        // 这里简单拼接（生产环境需严格校验或使用白名单）
        // 建议校验只含安全字符，或使用 LIKE 替代，但为保持灵活性，我们信任输入（内部工具）
        const safeRegex = regex.replace(/['"\\]/g, ''); // 简单过滤引号和反斜杠
        const query = `
            SELECT p.id, p.partList, l.lessonname
            FROM vapp_prereview_getprereviewresource AS p
            JOIN vapp_lesson_getendlessonlist AS l
                ON SUBSTRING(p.id, 1, LENGTH(p.id) - 1) = l.lessonid
            WHERE l.lessonname REGEXP ?
        `;
        const [rows] = await connection.query(query, [safeRegex]);
        console.log(`查询到 ${rows.length} 条记录。`);

        // 提取所有 URL
        const allUrls = [];
        rows.forEach(row => {
            try {
                const partList = JSON.parse(row.partList);
                if (Array.isArray(partList)) {
                    partList.forEach(item => {
                        if (item.url) allUrls.push(item.url);
                    });
                }
            } catch (e) {
                console.warn(`解析 partList 失败 (id=${row.id}):`, e.message);
            }
        });

        if (allUrls.length === 0) {
            console.log('没有需要删除的文件。');
            return;
        }

        // 提取文件名（键名）
        const keys = allUrls.map(url => {
            const clean = url.split('?')[0];
            return clean.substring(clean.lastIndexOf('/') + 1);
        }).filter(Boolean);

        // 修正日志：明确这是未去重的文件名数
        console.log(`从 URL 中提取到 ${keys.length} 个文件名（去重前 ${allUrls.length} 个 URL）。`);

        // 去重
        const uniqueKeys = [...new Set(keys)];
        if (uniqueKeys.length < keys.length) {
            console.log(`去重后得到 ${uniqueKeys.length} 个唯一文件。`);
        } else {
            console.log(`无重复文件名，共 ${uniqueKeys.length} 个文件。`);
        }

        // 执行删除
        const result = await deleteMultipleFiles(uniqueKeys, !execute);

        if (execute) {
            console.log(`删除完成：成功 ${result.success.length} 个，失败 ${result.failed.length} 个。`);
            if (result.failed.length) {
                console.log('失败列表:', result.failed);
            }
        } else {
            console.log(`[DRY-RUN] 将删除 ${uniqueKeys.length} 个文件（已列出）。`);
            console.log('如需实际执行，请添加 --execute 参数。');
        }

    } catch (err) {
        console.error('执行失败:', err);
        throw err;
    } finally {
        if (connection) connection.release();
        await pool.end();
    }
}

// ==================== 命令行入口 ====================
if (require.main === module) {
    const args = process.argv.slice(2);
    const regexArg = args.find(a => a.startsWith('--regex='));
    const execute = args.includes('--execute');

    if (!regexArg) {
        console.error('❌ 缺少 --regex 参数');
        console.log('用法: node deleteCosFiles.js --regex="正则表达式" [--execute]');
        process.exit(1);
    }

    const regex = regexArg.split('=').slice(1).join('='); // 支持正则中含 =
    main({ regex, execute })
        .then(() => process.exit(0))
        .catch(err => {
            console.error(err);
            process.exit(1);
        });
}

module.exports = { main };