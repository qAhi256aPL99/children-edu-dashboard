/**
 * syncCourses.js
 * 将 Excel 中的课程数据同步到数据库视图 vapp_lesson_getendlessonlist
 * 
 * 改进点：
 * 1. 仅当课程名称、序号或组号发生变化时才更新。
 * 2. 每个工作表独立查询其前缀对应的 classlevel（忽略 classlevel=0），取众数。
 * 3. 使用批量 UPSERT（INSERT ... ON DUPLICATE KEY UPDATE）一次性更新所有变更。
 * 
 * 使用 config.json 中的 mysql 配置和 syncFormPath（Excel 路径）
 * 
 * 命令行运行：
 *   node syncCourses.js                 # 默认 dry-run（仅预览，不更新）
 *   node syncCourses.js --execute       # 实际执行更新
 */

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const _ = require('lodash');
const xlsx = require('xlsx');

// 读取配置文件
const config = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'config.json'), 'utf8'));

// 创建数据库连接池
const db = mysql.createPool({
    host: config.mysql.host,
    port: config.mysql.port,
    user: config.mysql.user,
    password: config.mysql.password,
    database: config.mysql.database,
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
    connectTimeout: 20000,
});

// Excel 文件路径
const excelFileName = config.syncFormPath || 'template/renameSort.xlsx';
const excelPath = path.resolve(__dirname, excelFileName);
if (!fs.existsSync(excelPath)) {
    console.error(`❌ Excel 文件不存在: ${excelPath}`);
    console.error('请检查 config.json 中的 syncFormPath 配置，或确保默认文件 template/renameSort.xlsx 存在。');
    process.exit(1);
}
console.log(`读取 Excel 文件: ${excelPath}`);
const excel = xlsx.readFile(excelPath);

/**
 * 从课程名称提取匹配模式
 */
const pattern = (title) => {
    if (!title) return ['%', '%'];
    try {
        const [, p1, p2, p3] = title.match(/^([^-]+?-)(\d+-)?(.+?)$/);
        return [p1 + p2 + '%', '%-' + p3];
    } catch {
        return [`%${title}%`, `%${title}%`];
    }
};

/**
 * 字符串相似度（简单前缀匹配）
 */
function similarity(a, b) {
    if (a === b) return 1;
    if (!a || !b) return 0;
    let same = 0;
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
        if (a[i] === b[i]) same++;
    }
    return same / Math.max(a.length, b.length);
}

/**
 * 从课程名提取前缀（如 "K3-基础" -> "K3"）
 */
function extractPrefix(lessonname) {
    const match = lessonname && lessonname.match(/^[A-Za-z0-9]+/);
    return match ? match[0] : null;
}

/**
 * 匹配函数：从候选列表中找出最佳匹配
 */
function findBestMatch(inputName, inputRemark, candidates) {
    if (!candidates || candidates.length === 0) return null;

    // 精确匹配
    const exact = candidates.find(c => c.lessonname === inputName);
    if (exact) return exact;

    // 模式匹配
    const [p1, p2] = pattern(inputName);
    const [r1, r2] = pattern(inputRemark || '');
    const matched = candidates.filter(c => {
        const name = c.lessonname || '';
        return name.match(p1.replace(/%/g, '.*')) || name.match(p2.replace(/%/g, '.*'))
            || (inputRemark && (name.match(r1.replace(/%/g, '.*')) || name.match(r2.replace(/%/g, '.*'))));
    });
    if (matched.length === 0) return null;

    // 按相似度排序
    const scored = matched.map(c => {
        const nameScore = similarity(inputName, c.lessonname);
        const remarkScore = inputRemark ? similarity(inputRemark, c.lessonname) : 0;
        return { ...c, score: Math.max(nameScore, remarkScore) };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0];
}

/**
 * 主执行函数
 */
async function syncCourses(options = {}) {
    const { execute = false } = options;
    console.log(execute ? '开始同步课程数据（实际执行）...' : '🔍 DRY-RUN 模式（仅预览，不执行更新）');
    let connection;
    try {
        connection = await db.getConnection();
        if (execute) await connection.beginTransaction();

        // 获取现有课程列表（全部）
        const [allRecords] = await connection.query(
            'SELECT lessonid, lessonname, lessonno, classlevel FROM vapp_lesson_getendlessonlist'
        );
        console.log(`数据库中现有课程记录数: ${allRecords.length}`);

        let updateCount = 0;
        let skipCount = 0;
        let unknownPrefixCount = 0;
        let totalRows = 0;
        const updates = []; // 收集需要更新的记录 { lessonid, lessonname, lessonno, classlevel }

        // 遍历 Excel 工作表
        for (const sheetName of excel.SheetNames) {
            const sheet_json = xlsx.utils.sheet_to_json(excel.Sheets[sheetName]);
            totalRows += sheet_json.length;

            // ----- 查询该前缀对应的有效 classlevel（忽略 classlevel=0）-----
            const prefix = sheetName;
            const [rows] = await connection.query(
                `SELECT classlevel FROM vapp_lesson_getendlessonlist
                 WHERE lessonname LIKE ? AND classlevel != 0
                 GROUP BY classlevel`,
                [`${prefix}%`]
            );

            if (rows.length === 0) {
                console.warn(`⚠️  工作表 "${sheetName}" 在数据库中无有效 classlevel（排除0），跳过整个工作表`);
                unknownPrefixCount += sheet_json.length;
                continue;
            }

            let classlevel = rows[0].classlevel;
            if (rows.length > 1) {
                const [countRows] = await connection.query(
                    `SELECT classlevel, COUNT(*) as cnt FROM vapp_lesson_getendlessonlist
                     WHERE lessonname LIKE ? AND classlevel != 0
                     GROUP BY classlevel ORDER BY cnt DESC LIMIT 1`,
                    [`${prefix}%`]
                );
                classlevel = countRows[0].classlevel;
                const counts = rows.map(r => r.classlevel);
                console.warn(`⚠️  前缀 "${prefix}" 存在多个 classlevel: ${counts.join(', ')}，采用众数 ${classlevel}`);
            }

            console.log(`\n处理工作表: "${sheetName}" -> classlevel=${classlevel}，共 ${sheet_json.length} 行`);

            for (const item of sheet_json) {
                const newName = item['名称'] || '';
                const newNo = item['序号'];
                const remark = item['备注'] || '';

                if (!newName) {
                    console.warn('跳过空课程名行');
                    skipCount++;
                    continue;
                }

                const best = findBestMatch(newName, remark, allRecords);
                if (!best) {
                    console.log(`❌ 未匹配到课程: ${newName} (备注: ${remark})`);
                    skipCount++;
                    continue;
                }

                const lessonid = best.lessonid;
                const oldName = best.lessonname;
                const oldNo = best.lessonno;
                const oldCl = best.classlevel;

                // 变更检测
                const nameChanged = oldName !== newName;
                const noChanged = oldNo !== newNo;
                const clChanged = oldCl !== classlevel;

                if (!nameChanged && !noChanged && !clChanged) {
                    console.log(`  跳过 (无变化): ${oldName} (ID ${lessonid})`);
                    skipCount++;
                    continue;
                }

                const changes = [];
                if (nameChanged) changes.push(`名称: ${oldName} -> ${newName}`);
                if (noChanged) changes.push(`序号: ${oldNo} -> ${newNo}`);
                if (clChanged) changes.push(`组: ${oldCl} -> ${classlevel}`);
                console.log(`  更新: ${oldName} (ID ${lessonid}) -> ${changes.join('; ')}`);

                // 收集变更记录
                updates.push({ lessonid, lessonname: newName, lessonno: newNo, classlevel });
                updateCount++;
            }
        }

        // ----- 批量 UPSERT（如果 execute 且 updates 非空）-----
        if (execute && updates.length > 0) {
            const values = updates.map(u => [u.lessonid, u.lessonname, u.lessonno, u.classlevel]);
            const placeholders = values.map(() => '(?, ?, ?, ?)').join(', ');
            const flatValues = values.flat();
            const sql = `
                INSERT INTO vapp_lesson_getendlessonlist (lessonid, lessonname, lessonno, classlevel)
                VALUES ${placeholders}
                ON DUPLICATE KEY UPDATE
                lessonname = VALUES(lessonname),
                lessonno = VALUES(lessonno),
                classlevel = VALUES(classlevel)
            `;
            await connection.query(sql, flatValues);
            console.log(`批量执行 UPSERT，共 ${updates.length} 条`);
        }

        if (execute) {
            await connection.commit();
            console.log(`\n✅ 同步完成！共更新 ${updateCount} 条记录，跳过 ${skipCount} 条，忽略未知前缀 ${unknownPrefixCount} 条（总行数 ${totalRows}）。`);
        } else {
            console.log(`\n🔍 DRY-RUN 预览完成：将更新 ${updateCount} 条记录，跳过 ${skipCount} 条，忽略未知前缀 ${unknownPrefixCount} 条（总行数 ${totalRows}）。`);
            console.log('  未实际修改数据库。如需执行，请使用 --execute 参数。');
        }
    } catch (error) {
        if (connection && execute) await connection.rollback();
        console.error('同步失败:', error);
        throw error;
    } finally {
        if (connection) connection.release();
        await db.end();
    }
}

// ==================== 命令行入口 ====================
if (require.main === module) {
    const args = process.argv.slice(2);
    const execute = args.includes('--execute');

    syncCourses({ execute })
        .then(() => process.exit(0))
        .catch(err => {
            console.error(err);
            process.exit(1);
        });
}

module.exports = { syncCourses };