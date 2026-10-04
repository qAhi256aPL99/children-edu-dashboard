const { registerFromJson } = require('./register.js');

async function convertStudent(pool, studentId, options) {
  const id = Number(studentId);
  const mode = options?.mode || 'continue';
  const release = options?.release;
  const startDate = options?.startDate;
  if (!Number.isInteger(id) || id <= 0) throw new Error('学员 ID 无效');
  if (!release || !startDate) throw new Error('转正需要课程开放方式和开始日期');
  const [users] = await pool.query('SELECT id, name, admin FROM users WHERE id = ?', [id]);
  if (!users.length) throw new Error('未找到该学员');
  if (users[0].admin) throw new Error('管理员账号不能转正');

  const [existing] = await pool.query(
    `SELECT ul.lessonid, ul.complete, l.classlevel, l.lessonno
     FROM userlesson ul JOIN vapp_lesson_getendlessonlist l ON l.lessonid = ul.lessonid
     WHERE ul.id = ? ORDER BY l.classlevel, l.lessonno`, [id]
  );
  const [allLessons] = await pool.query(
    'SELECT lessonid, classlevel, lessonno FROM vapp_lesson_getendlessonlist WHERE classlevel > 0 ORDER BY classlevel, lessonno'
  );
  let start;
  if (mode === 'continue') {
    if (!existing.length) throw new Error('该学员没有试听课程，无法从试听课继续');
    const last = existing[existing.length - 1];
    const index = allLessons.findIndex(l => Number(l.lessonid) === Number(last.lessonid));
    start = allLessons[index + 1];
    if (!start) return { studentId: id, studentName: users[0].name, addedCourses: 0, message: '试听课程已经是完整课程计划' };
  } else if (mode === 'reassign') {
    const group = Number(options.startCourse?.group);
    const order = Number(options.startCourse?.order);
    start = allLessons.find(l => Number(l.classlevel) === group && Number(l.lessonno) === order);
    if (!start) throw new Error('未找到指定起始课程');
    await pool.query(
      `DELETE ul FROM userlesson ul JOIN vapp_lesson_getendlessonlist l ON l.lessonid = ul.lessonid
       WHERE ul.id = ? AND ul.complete = 0 AND (l.classlevel > ? OR (l.classlevel = ? AND l.lessonno >= ?))`,
      [id, start.classlevel, start.classlevel, start.lessonno]
    );
  } else throw new Error('转正模式无效');

  const result = await registerFromJson({
    students: [users[0].name],
    startCourse: { group: Number(start.classlevel), order: Number(start.lessonno) },
    release,
    startDate,
    trialCount: 0,
  }, { pool });
  const [countRows] = await pool.query('SELECT COUNT(*) AS total FROM userlesson WHERE id = ?', [id]);
  return { studentId: id, studentName: users[0].name, addedCourses: Number(countRows[0].total) - existing.length, result, message: '转正课程计划已生成' };
}

module.exports = { convertStudent };
