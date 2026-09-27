/**
 * deleteStudent.js
 * 安全删除学员及其所有关联数据，支持备份和预览
 * 
 * 关联表（可扩展）：userview, userlesson, member_paths, users
 * 
 * 安全特性：
 * - 默认 dry-run（预览）
 * - 实际删除需 --execute
 * - 删除前备份到 *_deleted 表
 * - 事务保证原子性
 * - 二次确认（输入学员姓名）
 * 
 * 命令行：
 *   node deleteStudent.js --id=<ID>                  # 预览
 *   node deleteStudent.js --name=<姓名>              # 预览
 *   node deleteStudent.js --id=<ID> --execute        # 执行删除
 *   node deleteStudent.js --name=<姓名> --execute    # 执行删除
 */

const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');
const { parseDateChinaToTimestamp } = require('./utils'); // 仅用于可能扩展，本脚本未使用

// 读取配置
const config = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'config.json'), 'utf8'));

// ---------- 关联表配置 ----------
// 定义所有与学员关联的表，及其外键字段和匹配方式
const RELATED_TABLES = [
    { name: 'userview', foreignKey: 'uid_id', match: 'prefix' },   // uid_id LIKE 'id_%'
    { name: 'userlesson', foreignKey: 'id', match: 'exact' },      // id = ?
    //   { name: 'member_paths', foreignKey: 'member_id', match: 'exact' },
    // 可继续扩展其他表，如 orders, payments 等
];

// 删除顺序（先子表后主表）
const DELETE_ORDER = ['userview', 'userlesson']; // member_paths 可加在合适位置

function createPool() {
    return mysql.createPool({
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
}

/**
 * 从课程名提取前缀（仅用于日志，本脚本未用）
 */
function extractGroupPrefix(lessonname) {
    if (!lessonname) return '未知';
    const match = lessonname.match(/^[A-Za-z0-9]+/);
    return match ? match[0] : '未知';
}

/**
 * 获取学员在各关联表中的记录数
 */
async function getRelatedCounts(connection, studentId) {
    const counts = {};
    for (const table of RELATED_TABLES) {
        let sql;
        let params;
        if (table.match === 'prefix') {
            sql = `SELECT COUNT(*) AS cnt FROM ${table.name} WHERE ${table.foreignKey} LIKE ?`;
            params = [`${studentId}_%`];
        } else {
            sql = `SELECT COUNT(*) AS cnt FROM ${table.name} WHERE ${table.foreignKey} = ?`;
            params = [studentId];
        }
        const [rows] = await connection.query(sql, params);
        counts[table.name] = rows[0].cnt;
    }
    return counts;
}

/**
 * 确保备份表存在（自动创建 *_deleted 表，并添加 deleted_at 列）
 */
async function ensureBackupTables(connection) {
    // 为每个关联表创建备份表
    for (const table of RELATED_TABLES) {
        const backupName = table.name + '_deleted';
        try {
            await connection.query(`CREATE TABLE IF NOT EXISTS ${backupName} LIKE ${table.name}`);
            // 检查 deleted_at 列
            const [col] = await connection.query(`SHOW COLUMNS FROM ${backupName} LIKE 'deleted_at'`);
            if (col.length === 0) {
                await connection.query(`ALTER TABLE ${backupName} ADD COLUMN deleted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, ADD INDEX idx_deleted_at (deleted_at)`);
            }
        } catch (e) {
            // 若原表不存在，跳过（但理论上应存在）
            console.warn(`备份表 ${backupName} 创建跳过（可能原表不存在）:`, e.message);
        }
    }
    // 单独处理 users 表备份
    try {
        await connection.query(`CREATE TABLE IF NOT EXISTS users_deleted LIKE users`);
        const [col] = await connection.query(`SHOW COLUMNS FROM users_deleted LIKE 'deleted_at'`);
        if (col.length === 0) {
            await connection.query(`ALTER TABLE users_deleted ADD COLUMN deleted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, ADD INDEX idx_deleted_at (deleted_at)`);
        }
    } catch (e) {
        console.warn('users_deleted 创建失败:', e.message);
    }
}

/**
 * 搜索学生（按姓名模糊匹配）
 */
async function searchStudents(name) {
    if (!name || typeof name !== 'string' || name.trim() === '') {
        throw new Error('请提供有效的姓名');
    }
    const pool = createPool();
    const connection = await pool.getConnection();
    try {
        const [rows] = await connection.query(
            'SELECT id, name, code FROM users WHERE name LIKE ? ORDER BY id',
            [`%${name.trim()}%`]
        );
        return rows;
    } finally {
        connection.release();
        await pool.end();
    }
}

/**
 * 预览删除（只查询统计，不执行写入）
 */
async function previewDelete(studentId, options = {}) {
    if (!Number.isInteger(studentId) || studentId <= 0) {
        throw new Error('学生ID必须是正整数');
    }
    const activePool = options.pool || createPool();
    const connection = await activePool.getConnection();
    try {
        const [userRows] = await connection.query(
            'SELECT id, name, code FROM users WHERE id = ?',
            [studentId]
        );
        if (userRows.length === 0) {
            return { exists: false, message: `未找到 ID 为 ${studentId} 的学生` };
        }
        const student = userRows[0];

        // 获取各关联表记录数
        const counts = await getRelatedCounts(connection, studentId);
        // 额外获取未完成课程数（从 userlesson）
        const [unfinished] = await connection.query(
            'SELECT COUNT(*) AS cnt FROM userlesson WHERE id = ? AND complete = 0',
            [studentId]
        );
        counts.unfinishedLessons = unfinished[0].cnt || 0;

        // 获取按课程组分组的统计（可选，用于展示）
        const [groupRows] = await connection.query(
            `SELECT l.lessonname, u.complete
       FROM userlesson u
       JOIN vapp_lesson_getendlessonlist l ON u.lessonid = l.lessonid
       WHERE u.id = ?
       ORDER BY l.classlevel, l.lessonno`,
            [studentId]
        );
        const groupMap = {};
        groupRows.forEach(row => {
            const group = extractGroupPrefix(row.lessonname);
            if (!groupMap[group]) groupMap[group] = { total: 0, unfinished: 0 };
            groupMap[group].total++;
            if (row.complete === 0) groupMap[group].unfinished++;
        });
        const groups = Object.entries(groupMap).map(([group, stats]) => ({
            group,
            total: stats.total,
            unfinished: stats.unfinished
        })).sort((a, b) => a.group.localeCompare(b.group));

        return {
            exists: true,
            student,
            stats: {
                ...counts,
                totalLessons: counts.userlesson || 0,
                unfinishedLessons: counts.unfinishedLessons,
                memberPaths: counts.member_paths || 0,
                userview: counts.userview || 0,
                groups,
            }
        };
    } finally {
        connection.release();
        if (!options.pool) {
            await activePool.end();
        }
    }
}

/**
 * 实际删除（含备份）
 */
async function deleteStudentById(studentId, options = {}) {
    const { execute = false, skipConfirm = false, pool: externalPool } = options;
    if (!Number.isInteger(studentId) || studentId <= 0) {
        throw new Error('学生ID必须是正整数');
    }
    if (!execute) {
        const preview = await previewDelete(studentId, { pool: externalPool });
        if (!preview.exists) {
            return { success: false, message: `未找到 ID 为 ${studentId} 的学生` };
        }
        return {
            success: false,
            dryRun: true,
            message: 'dry-run 模式，未执行删除。如需实际删除，请使用 --execute 参数。',
            preview,
        };
    }

    const activePool = externalPool || createPool();
    const connection = await activePool.getConnection();
    try {
        // 再次查询学生信息
        const [userRows] = await connection.query(
            'SELECT id, name, code FROM users WHERE id = ?',
            [studentId]
        );
        if (userRows.length === 0) {
            throw new Error(`学生 ID ${studentId} 不存在`);
        }
        const student = userRows[0];

        await connection.beginTransaction();
        await ensureBackupTables(connection);

        const deletedCounts = {};

        // 按顺序删除子表
        for (const tableName of DELETE_ORDER) {
            const table = RELATED_TABLES.find(t => t.name === tableName);
            if (!table) continue;
            // 备份
            let backupSql;
            let params;
            if (table.match === 'prefix') {
                backupSql = `REPLACE INTO ${tableName}_deleted SELECT *, NOW() FROM ${tableName} WHERE ${table.foreignKey} LIKE ?`;
                params = [`${studentId}_%`];
            } else {
                backupSql = `REPLACE INTO ${tableName}_deleted SELECT *, NOW() FROM ${tableName} WHERE ${table.foreignKey} = ?`;
                params = [studentId];
            }
            await connection.query(backupSql, params);
            // 删除
            let delSql;
            if (table.match === 'prefix') {
                delSql = `DELETE FROM ${tableName} WHERE ${table.foreignKey} LIKE ?`;
            } else {
                delSql = `DELETE FROM ${tableName} WHERE ${table.foreignKey} = ?`;
            }
            const [result] = await connection.query(delSql, params);
            deletedCounts[tableName] = result.affectedRows;
        }

        // 备份并删除 users
        await connection.query(
            'REPLACE INTO users_deleted SELECT *, NOW() FROM users WHERE id = ?',
            [studentId]
        );
        const [userResult] = await connection.query('DELETE FROM users WHERE id = ?', [studentId]);
        deletedCounts.users = userResult.affectedRows;

        await connection.commit();

        return {
            success: true,
            message: `已删除学员 ${student.name} (ID: ${studentId}) 并已备份`,
            deleted: deletedCounts,
        };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
        if (!externalPool) {
            await activePool.end();
        }
    }
}

/**
 * 按姓名删除（若唯一则执行，否则返回候选列表）
 */
async function deleteStudentByName(name, options = {}) {
    if (!name || typeof name !== 'string' || name.trim() === '') {
        throw new Error('请提供有效的姓名');
    }
    const pool = createPool();
    const connection = await pool.getConnection();
    try {
        const [rows] = await connection.query(
            'SELECT id, name FROM users WHERE name = ?',
            [name.trim()]
        );
        if (rows.length === 0) {
            return { success: false, message: `未找到姓名为 "${name}" 的学生` };
        }
        if (rows.length === 1) {
            return await deleteStudentById(rows[0].id, options);
        } else {
            return {
                success: false,
                message: `找到 ${rows.length} 个名为 "${name}" 的学生，请使用 --id 指定具体删除`,
                candidates: rows.map(r => ({ id: r.id, name: r.name })),
            };
        }
    } finally {
        connection.release();
        await pool.end();
    }
}

// ==================== 命令行入口 ====================
if (require.main === module) {
    (async () => {
        const args = process.argv.slice(2);
        const argId = args.find(a => a.startsWith('--id='));
        const argName = args.find(a => a.startsWith('--name='));
        const hasExecute = args.includes('--execute');
        const hasHelp = args.includes('--help') || args.includes('-h');

        if (hasHelp || (!argId && !argName)) {
            console.log(`
使用方法：
  # 预览（默认）
  node deleteStudent.js --id=<学生ID>
  node deleteStudent.js --name=<姓名>

  # 实际执行（需要交互确认）
  node deleteStudent.js --id=<学生ID> --execute
  node deleteStudent.js --name=<姓名> --execute

说明：
  - 默认是 dry-run 模式，只显示要删除的数据统计，不执行任何写入。
  - 删除前会备份数据到 *_deleted 表。
  - 实际执行时，会要求输入学员姓名以二次确认。
  - 无 --force 参数，确保安全。
`);
            process.exit(0);
        }

        let promise;
        if (argId) {
            const id = parseInt(argId.split('=')[1], 10);
            if (isNaN(id)) { console.error('--id 必须为整数'); process.exit(1); }
            if (hasExecute) {
                // 先预览，然后确认
                const preview = await previewDelete(id);
                if (!preview.exists) {
                    console.error('学生不存在');
                    process.exit(1);
                }
                console.log('📋 预览信息:');
                console.log(`  姓名: ${preview.student.name}`);
                console.log(`  注册码: ${preview.student.code}`);
                console.log('  关联数据统计:');
                for (const [table, count] of Object.entries(preview.stats)) {
                    if (table === 'groups' || table === 'unfinishedLessons' || table === 'totalLessons') continue;
                    console.log(`    ${table}: ${count} 条`);
                }
                console.log(`  未完成课程数: ${preview.stats.unfinishedLessons}`);
                if (preview.stats.groups && preview.stats.groups.length) {
                    console.log('📚 按课程组分组的统计:');
                    console.table(preview.stats.groups.map(g => ({
                        组名: g.group,
                        总课程: g.total,
                        未完成: g.unfinished
                    })));
                }

                const readline = require('readline').createInterface({
                    input: process.stdin,
                    output: process.stdout
                });
                const question = (q) => new Promise(resolve => readline.question(q, resolve));
                const answer = await question(`⚠️  确认删除学员 "${preview.student.name}" ？请输入该学员的姓名以确认: `);
                readline.close();
                if (answer.trim() !== preview.student.name) {
                    console.log('❌ 姓名不匹配，操作取消');
                    process.exit(0);
                }
                promise = deleteStudentById(id, { execute: true, skipConfirm: true });
            } else {
                promise = previewDelete(id).then(preview => ({
                    success: false,
                    dryRun: true,
                    message: 'dry-run 模式，未执行删除。如需实际删除，请使用 --execute 参数。',
                    preview,
                }));
            }
        } else if (argName) {
            const name = argName.split('=')[1];
            if (!name) { console.error('请提供姓名'); process.exit(1); }
            if (hasExecute) {
                // 先检查是否唯一
                const pool = createPool();
                const conn = await pool.getConnection();
                const [rows] = await conn.query('SELECT id, name FROM users WHERE name = ?', [name]);
                conn.release();
                await pool.end();
                if (rows.length === 0) {
                    console.error(`未找到姓名为 "${name}" 的学生`);
                    process.exit(1);
                }
                if (rows.length > 1) {
                    console.error(`找到 ${rows.length} 个名为 "${name}" 的学生，请使用 --id 指定`);
                    console.table(rows.map(r => ({ ID: r.id, 姓名: r.name })));
                    process.exit(1);
                }
                const id = rows[0].id;
                // 预览确认
                const preview = await previewDelete(id);
                console.log('📋 预览信息:');
                console.log(`  姓名: ${preview.student.name}`);
                console.log(`  注册码: ${preview.student.code}`);
                console.log('  关联数据统计:');
                for (const [table, count] of Object.entries(preview.stats)) {
                    if (table === 'groups' || table === 'unfinishedLessons' || table === 'totalLessons') continue;
                    console.log(`    ${table}: ${count} 条`);
                }
                console.log(`  未完成课程数: ${preview.stats.unfinishedLessons}`);
                if (preview.stats.groups && preview.stats.groups.length) {
                    console.log('📚 按课程组分组的统计:');
                    console.table(preview.stats.groups.map(g => ({
                        组名: g.group,
                        总课程: g.total,
                        未完成: g.unfinished
                    })));
                }
                const readline = require('readline').createInterface({
                    input: process.stdin,
                    output: process.stdout
                });
                const question = (q) => new Promise(resolve => readline.question(q, resolve));
                const answer = await question(`⚠️  确认删除学员 "${preview.student.name}" ？请输入该学员的姓名以确认: `);
                readline.close();
                if (answer.trim() !== preview.student.name) {
                    console.log('❌ 姓名不匹配，操作取消');
                    process.exit(0);
                }
                promise = deleteStudentById(id, { execute: true, skipConfirm: true });
            } else {
                // dry-run: 先检查唯一性
                const pool = createPool();
                const conn = await pool.getConnection();
                const [rows] = await conn.query('SELECT id, name FROM users WHERE name = ?', [name]);
                conn.release();
                await pool.end();
                if (rows.length === 0) {
                    console.error(`未找到姓名为 "${name}" 的学生`);
                    process.exit(1);
                }
                if (rows.length > 1) {
                    console.error(`找到 ${rows.length} 个名为 "${name}" 的学生，请使用 --id 指定`);
                    console.table(rows.map(r => ({ ID: r.id, 姓名: r.name })));
                    process.exit(1);
                }
                const id = rows[0].id;
                promise = previewDelete(id).then(preview => ({
                    success: false,
                    dryRun: true,
                    message: 'dry-run 模式，未执行删除。如需实际删除，请使用 --execute 参数。',
                    preview,
                }));
            }
        }

        const result = await promise;
        if (result.success) {
            console.log('✅', result.message);
            console.log('  删除统计:', result.deleted);
        } else if (result.dryRun) {
            console.log('🔍 预览模式:');
            if (result.preview && result.preview.student) {
                console.log(`  姓名: ${result.preview.student.name}`);
                console.log(`  注册码: ${result.preview.student.code}`);
                console.log('  关联数据统计:');
                for (const [table, count] of Object.entries(result.preview.stats)) {
                    if (table === 'groups' || table === 'unfinishedLessons' || table === 'totalLessons') continue;
                    console.log(`    ${table}: ${count} 条`);
                }
                console.log(`  未完成课程数: ${result.preview.stats.unfinishedLessons}`);
                if (result.preview.stats.groups && result.preview.stats.groups.length) {
                    console.log('📚 按课程组分组的统计:');
                    console.table(result.preview.stats.groups.map(g => ({
                        组名: g.group,
                        总课程: g.total,
                        未完成: g.unfinished
                    })));
                }
            }
            console.log('💡 如需实际删除，请带上 --execute 参数');
        } else {
            console.error('❌', result.message);
            if (result.candidates) {
                console.log('候选:');
                console.table(result.candidates);
            }
        }
        process.exit(result.success ? 0 : 1);
    })().catch(err => {
        console.error('❌ 操作失败:', err.message);
        process.exit(1);
    });
}

// ==================== 导出 ====================
module.exports = {
    searchStudents,
    previewDelete,
    deleteStudentById,
    deleteStudentByName,
};
