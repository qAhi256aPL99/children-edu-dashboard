import { useEffect, useMemo, useState } from 'react';
import {
  App as AntApp,
  Alert,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Layout,
  Menu,
  Modal,
  Progress,
  Result,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  BookOutlined,
  CalendarOutlined,
  CopyOutlined,
  DatabaseOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  EyeInvisibleOutlined,
  LogoutOutlined,
  TeamOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';

const { Header, Content, Sider } = Layout;
const { Text, Title } = Typography;
const TOKEN_KEY = 'compassAdminToken';
const ENVIRONMENT_KEY = 'compassAdminEnvironment';
const ACCOUNT_KEY = 'compassAdminAccount';
const ACTIVE_VIEW_KEY = 'compassAdminActiveView';
const AVAILABLE_VIEWS = ['register', 'students', 'courses'];

function getInitialView() {
  const hashView = window.location.hash.replace(/^#/, '');
  if (AVAILABLE_VIEWS.includes(hashView)) return hashView;
  const savedView = sessionStorage.getItem(ACTIVE_VIEW_KEY);
  return AVAILABLE_VIEWS.includes(savedView) ? savedView : 'register';
}

async function readResponse(response) {
  const contentType = response.headers.get('content-type') || '';
  const body = contentType.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) {
    throw new Error((body && body.message) || body || '请求失败（' + response.status + '）');
  }
  return body;
}

function Dashboard() {
  const { message, modal } = AntApp.useApp();
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '');
  const [environment, setEnvironment] = useState(() => sessionStorage.getItem(ENVIRONMENT_KEY) || 'test');
  const [account, setAccount] = useState(() => sessionStorage.getItem(ACCOUNT_KEY) || '');
  const [loginEnvironment, setLoginEnvironment] = useState('test');
  const [loginLoading, setLoginLoading] = useState(false);
  const [courseLoading, setCourseLoading] = useState(false);
  const [registerLoading, setRegisterLoading] = useState(false);
  const [studentLoading, setStudentLoading] = useState(false);
  const [editLoading, setEditLoading] = useState(false);
  const [courses, setCourses] = useState([]);
  const [registered, setRegistered] = useState([]);
  const [activeKey, setActiveKey] = useState(getInitialView);
  const [students, setStudents] = useState([]);
  const [studentKeyword, setStudentKeyword] = useState('');
  const [studentPagination, setStudentPagination] = useState({ page: 1, pageSize: 20, total: 0 });
  const [editingStudent, setEditingStudent] = useState(null);
  const [managedCourses, setManagedCourses] = useState([]);
  const [managedCourseKeyword, setManagedCourseKeyword] = useState('');
  const [managedCourseLoading, setManagedCourseLoading] = useState(false);
  const [managedCoursePagination, setManagedCoursePagination] = useState({ page: 1, pageSize: 20, total: 0 });
  const [editingCourse, setEditingCourse] = useState(null);
  const [courseEditLoading, setCourseEditLoading] = useState(false);
  const [visiblePasswords, setVisiblePasswords] = useState({});
  const [planningStudent, setPlanningStudent] = useState(null);
  const [lessonPlan, setLessonPlan] = useState([]);
  const [lessonPlanLoading, setLessonPlanLoading] = useState(false);
  const [editingPlannedLesson, setEditingPlannedLesson] = useState(null);
  const [lessonPlanSaving, setLessonPlanSaving] = useState(false);
  const [planAdjustmentOpen, setPlanAdjustmentOpen] = useState(false);
  const [planAdjustmentLoading, setPlanAdjustmentLoading] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [batchFrequencyOpen, setBatchFrequencyOpen] = useState(false);
  const [batchFrequencyLoading, setBatchFrequencyLoading] = useState(false);
  const [deletePreviewStudent, setDeletePreviewStudent] = useState(null);
  const [deletePreview, setDeletePreview] = useState(null);
  const [deletePreviewLoading, setDeletePreviewLoading] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [lessonPlanFilter, setLessonPlanFilter] = useState('all');
  const [conversionStudent, setConversionStudent] = useState(null);
  const [conversionLoading, setConversionLoading] = useState(false);
  const [loginForm] = Form.useForm();
  const [registerForm] = Form.useForm();
  const [editForm] = Form.useForm();
  const [courseEditForm] = Form.useForm();
  const [lessonPlanForm] = Form.useForm();
  const [planAdjustmentForm] = Form.useForm();
  const [batchFrequencyForm] = Form.useForm();
  const [deleteConfirmForm] = Form.useForm();
  const [conversionForm] = Form.useForm();
  const registrationType = Form.useWatch('registrationType', registerForm) || 'trial';
  const releaseMode = Form.useWatch('releaseMode', registerForm) || 'weekday';
  const planAction = Form.useWatch('action', planAdjustmentForm) || 'shift';
  const planReleaseMode = Form.useWatch('releaseMode', planAdjustmentForm) || 'batch';
  const planScope = Form.useWatch('scope', planAdjustmentForm) || 'future';

  const headers = useMemo(() => ({ Authorization: 'Bearer ' + token }), [token]);
  const lessonPlanStats = useMemo(() => {
    const completed = lessonPlan.filter((item) => item.complete).length;
    const precompleted = lessonPlan.filter((item) => item.precomplete).length;
    return {
      total: lessonPlan.length,
      completed,
      unfinished: lessonPlan.length - completed,
      precompleted,
      percent: lessonPlan.length ? Math.round(completed / lessonPlan.length * 100) : 0,
    };
  }, [lessonPlan]);
  const filteredLessonPlan = useMemo(() => lessonPlan.filter((item) => {
    if (lessonPlanFilter === 'completed') return item.complete;
    if (lessonPlanFilter === 'unfinished') return !item.complete;
    if (lessonPlanFilter === 'preview-unfinished') return !item.precomplete;
    return true;
  }), [lessonPlan, lessonPlanFilter]);

  const login = async ({ username, password, environment: selectedEnvironment }) => {
    setLoginLoading(true);
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user: username.trim(),
          passwd: password,
          environment: selectedEnvironment,
        }),
      });
      const result = await readResponse(response);
      sessionStorage.setItem(TOKEN_KEY, result.data.token);
      sessionStorage.setItem(ENVIRONMENT_KEY, result.data.environment);
      sessionStorage.setItem(ACCOUNT_KEY, result.data.user);
      setToken(result.data.token);
      setEnvironment(result.data.environment);
      setAccount(result.data.user);
      loginForm.resetFields();
      message.success('已连接' + (result.data.environment === 'production' ? '生产数据库' : '测试数据库'));
    } catch (error) {
      message.error(error.message);
    } finally {
      setLoginLoading(false);
    }
  };

  const logout = () => {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(ENVIRONMENT_KEY);
    sessionStorage.removeItem(ACCOUNT_KEY);
    setToken('');
    setAccount('');
    setCourses([]);
    setRegistered([]);
    setStudents([]);
    setManagedCourses([]);
  };

  const searchCourses = async (searchValue) => {
    const prefix = String(searchValue ?? registerForm.getFieldValue('coursePrefix') ?? '').trim();
    if (!prefix) {
      message.warning('请先输入课程前缀');
      return;
    }
    registerForm.setFieldsValue({ coursePrefix: prefix, startCourse: undefined });
    setCourses([]);
    setCourseLoading(true);
    try {
      const response = await fetch('/api/courses?prefix=' + encodeURIComponent(prefix), {
        headers,
        cache: 'no-store',
      });
      const result = await readResponse(response);
      setCourses([...result.data]);
      message.success(result.data.length ? '找到 ' + result.data.length + ' 门课程' : '没有找到匹配课程');
    } catch (error) {
      message.error(error.message);
    } finally {
      setCourseLoading(false);
    }
  };

  const register = async (values) => {
    const students = values.students.split(/\r?\n/).map((name) => name.trim()).filter(Boolean);
    const isTrial = values.registrationType === 'trial';
    const release = isTrial
      ? { type: 'batch', batchSize: values.trialCount }
      : values.releaseMode === 'batch'
        ? { type: 'batch', batchSize: values.batchSize }
        : { type: 'weekday', weekdays: values.weekdays };
    setRegisterLoading(true);
    try {
      const response = await fetch('/api/register', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          students,
          startCourse: JSON.parse(values.startCourse),
          release,
          startDate: values.startDate.format('YYYY-MM-DD'),
          trialCount: isTrial ? values.trialCount : 0,
        }),
      });
      const result = await readResponse(response);
      setRegistered(result.data);
      message.success('成功注册 ' + result.data.length + ' 位学员');
    } catch (error) {
      message.error(error.message);
    } finally {
      setRegisterLoading(false);
    }
  };

  const copyResults = async () => {
    const text = registered.map((item) => [item.name, item.code].join('\t')).join('\n');
    await navigator.clipboard.writeText(text);
    message.success('注册结果已复制');
  };

  const loadStudents = async (page = 1, keyword = studentKeyword) => {
    setStudentLoading(true);
    try {
      const query = new URLSearchParams({
        page: String(page),
        pageSize: String(studentPagination.pageSize),
      });
      if (keyword.trim()) query.set('keyword', keyword.trim());
      const response = await fetch('/api/students?' + query.toString(), { headers });
      const result = await readResponse(response);
      setStudents(result.data.items);
      setStudentPagination(result.data.pagination);
    } catch (error) {
      message.error(error.message);
    } finally {
      setStudentLoading(false);
    }
  };

  const loadManagedCourses = async (page = 1, keyword = managedCourseKeyword) => {
    setManagedCourseLoading(true);
    try {
      const query = new URLSearchParams({
        page: String(page),
        pageSize: String(managedCoursePagination.pageSize),
      });
      if (keyword.trim()) query.set('keyword', keyword.trim());
      const response = await fetch('/api/course-management?' + query.toString(), { headers });
      const result = await readResponse(response);
      setManagedCourses(result.data.items);
      setManagedCoursePagination(result.data.pagination);
    } catch (error) {
      message.error(error.message);
    } finally {
      setManagedCourseLoading(false);
    }
  };

  useEffect(() => {
    if (token && activeKey === 'students') {
      loadStudents(1);
    }
    if (token && activeKey === 'courses') {
      loadManagedCourses(1);
    }
  }, [token, activeKey]);

  useEffect(() => {
    sessionStorage.setItem(ACTIVE_VIEW_KEY, activeKey);
    if (window.location.hash !== '#' + activeKey) {
      window.history.replaceState(null, '', '#' + activeKey);
    }
  }, [activeKey]);

  useEffect(() => {
    const handleHashChange = () => {
      const nextView = window.location.hash.replace(/^#/, '');
      if (AVAILABLE_VIEWS.includes(nextView)) setActiveKey(nextView);
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const saveStudent = async () => {
    const values = await editForm.validateFields();
    setEditLoading(true);
    try {
      const response = await fetch('/api/students/' + editingStudent.id, {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      const result = await readResponse(response);
      if (editingStudent.isCurrentUser && result.data.user) {
        sessionStorage.setItem(ACCOUNT_KEY, result.data.user);
        setAccount(result.data.user);
      }
      setEditingStudent(null);
      message.success('学员资料已更新');
      loadStudents(studentPagination.page);
    } catch (error) {
      message.error(error.message);
    } finally {
      setEditLoading(false);
    }
  };

  const saveCourse = async () => {
    const values = await courseEditForm.validateFields();
    setCourseEditLoading(true);
    try {
      const response = await fetch('/api/course-management/' + editingCourse.lessonid, {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      await readResponse(response);
      setEditingCourse(null);
      message.success('课程信息已更新');
      loadManagedCourses(managedCoursePagination.page);
    } catch (error) {
      message.error(error.message);
    } finally {
      setCourseEditLoading(false);
    }
  };

  const openDeletePreview = async (student) => {
    setDeletePreviewStudent(student);
    setDeletePreview(null);
    setDeletePreviewLoading(true);
    deleteConfirmForm.resetFields();
    try {
      const response = await fetch('/api/students/' + student.id + '/delete-preview', { headers, cache: 'no-store' });
      const result = await readResponse(response);
      setDeletePreview(result.data);
    } catch (error) {
      setDeletePreviewStudent(null);
      message.error(error.message);
    } finally {
      setDeletePreviewLoading(false);
    }
  };

  const deleteStudent = async () => {
    const values = await deleteConfirmForm.validateFields();
    const student = deletePreviewStudent;
    setDeleteLoading(true);
    try {
      const response = await fetch('/api/students/' + student.id, {
        method: 'DELETE',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmName: values.confirmName }),
      });
      await readResponse(response);
      message.success('已删除并备份学员 ' + student.name);
      setDeletePreviewStudent(null);
      setDeletePreview(null);
      setSelectedStudentIds((ids) => ids.filter((id) => id !== student.id));
      loadStudents(studentPagination.page);
    } catch (error) {
      message.error(error.message);
    } finally {
      setDeleteLoading(false);
    }
  };

  const submitBatchFrequency = async (values) => {
    setBatchFrequencyLoading(true);
    try {
      const requestBatch = async (preview) => {
        const response = await fetch('/api/students/batch-frequency', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ studentIds: selectedStudentIds, batchSize: values.batchSize, preview }),
        });
        return readResponse(response);
      };
      const preview = (await requestBatch(true)).data;
      modal.confirm({
        title: '确认调整 ' + preview.studentCount + ' 位学员？',
        content: (
          <div>
            <p>新的频率：每周放课 {preview.batchSize} 节</p>
            <p>预计影响：{preview.affectedCourses} 节课程</p>
            {preview.items.map((item) => <p key={item.studentId}>{item.studentName}：{item.affectedCourses} 节</p>)}
          </div>
        ),
        okText: '确认执行',
        cancelText: '返回修改',
        onOk: async () => {
          const result = (await requestBatch(false)).data;
          message.success('已调整 ' + result.studentCount + ' 位学员，共 ' + result.affectedCourses + ' 节课程');
          setBatchFrequencyOpen(false);
          setSelectedStudentIds([]);
          batchFrequencyForm.resetFields();
          loadStudents(studentPagination.page);
        },
      });
    } catch (error) {
      message.error(error.message);
    } finally {
      setBatchFrequencyLoading(false);
    }
  };

  const convertStudent = async (values) => {
    setConversionLoading(true);
    try {
      const response = await fetch('/api/students/' + conversionStudent.id + '/convert', {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: values.mode,
          startDate: values.startDate.format('YYYY-MM-DD'),
          release: values.releaseMode === 'batch' ? { type: 'batch', batchSize: values.batchSize } : { type: 'weekday', weekdays: values.weekdays },
          startCourse: values.mode === 'reassign' ? { group: values.startGroup, order: values.startOrder } : undefined,
        }),
      });
      const result = await readResponse(response);
      message.success(result.data.message + '，新增 ' + result.data.addedCourses + ' 节课程');
      setConversionStudent(null);
      conversionForm.resetFields();
      loadStudents(studentPagination.page);
    } catch (error) { message.error(error.message); } finally { setConversionLoading(false); }
  };

  const showPassword = async (student) => {
    try {
      const response = await fetch('/api/students/' + student.id + '/password', { headers });
      const result = await readResponse(response);
      setVisiblePasswords((current) => ({ ...current, [student.id]: result.data.password }));
    } catch (error) {
      message.error(error.message);
    }
  };

  const openLessonPlan = async (student) => {
    setPlanningStudent(student);
    setLessonPlanFilter('all');
    setLessonPlanLoading(true);
    try {
      const response = await fetch('/api/students/' + student.id + '/lesson-plan', { headers });
      const result = await readResponse(response);
      setLessonPlan(result.data.items);
    } catch (error) {
      setPlanningStudent(null);
      message.error(error.message);
    } finally {
      setLessonPlanLoading(false);
    }
  };

  const savePlannedLesson = async () => {
    const values = await lessonPlanForm.validateFields();
    setLessonPlanSaving(true);
    try {
      const response = await fetch(
        '/api/students/' + planningStudent.id + '/lesson-plan/' + editingPlannedLesson.lessonid,
        {
          method: 'PUT',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            starttime: values.startDate.startOf('day').unix(),
            precomplete: values.precomplete,
            complete: values.complete,
          }),
        }
      );
      await readResponse(response);
      setEditingPlannedLesson(null);
      message.success('课程计划已更新');
      await openLessonPlan(planningStudent);
      loadStudents(studentPagination.page);
    } catch (error) {
      message.error(error.message);
    } finally {
      setLessonPlanSaving(false);
    }
  };

  const submitLessonPlanAdjustment = async (values, preview) => {
    const isPause = values.action === 'pause';
    const isShift = values.action === 'shift' || isPause;
    const endpoint = isShift ? 'shift' : 'reschedule';
    const pauseDays = isPause ? values.resumeDate.startOf('day').diff(values.pauseDate.startOf('day'), 'day') : null;
    const common = {
      scope: isPause || values.scope === 'fromDate' ? 'all' : values.scope,
      fromtime: isPause
        ? values.pauseDate.startOf('day').unix()
        : values.scope === 'fromDate' ? values.effectiveDate.startOf('day').unix() : undefined,
      preview,
    };
    const body = isShift
      ? { ...common, days: isPause ? pauseDays : values.days }
      : {
          ...common,
          starttime: values.startDate.startOf('day').unix(),
          release: values.releaseMode === 'batch'
            ? { type: 'batch', batchSize: values.batchSize }
            : { type: 'weekday', weekdays: values.weekdays },
        };
    const response = await fetch('/api/students/' + planningStudent.id + '/lesson-plan/' + endpoint, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return readResponse(response);
  };

  const adjustLessonPlan = async (values) => {
    setPlanAdjustmentLoading(true);
    try {
      const preview = await submitLessonPlanAdjustment(values, true);
      const data = preview.data;
      if (!data.affectedCourses) {
        message.info('当前条件下没有需要调整的课程');
        return;
      }
      modal.confirm({
        title: '确认调整 ' + data.affectedCourses + ' 节课程？',
        content: (
          <div>
            <p>首节：{dayjs.unix(data.firstOldStarttime).format('YYYY-MM-DD')} → {dayjs.unix(data.firstNewStarttime).format('YYYY-MM-DD')}</p>
            <p>末节：{dayjs.unix(data.lastOldStarttime).format('YYYY-MM-DD')} → {dayjs.unix(data.lastNewStarttime).format('YYYY-MM-DD')}</p>
          </div>
        ),
        okText: '确认执行',
        cancelText: '返回修改',
        onOk: async () => {
          const result = await submitLessonPlanAdjustment(values, false);
          message.success('已调整 ' + result.data.affectedCourses + ' 节课程');
          setPlanAdjustmentOpen(false);
          await openLessonPlan(planningStudent);
          loadStudents(studentPagination.page);
        },
      });
    } catch (error) {
      message.error(error.message);
    } finally {
      setPlanAdjustmentLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="login-page">
        <Card className="login-card" bordered={false}>
          <div className="brand-lockup"><div className="brand-mark">C</div><div><strong>Compass Kids</strong><span>管理中台</span></div></div>
          <Text type="secondary">使用管理员账号和密码登录，并选择本次操作连接的数据库。注册码仅用于新学员注册后的首次登录。</Text>
          <Form form={loginForm} layout="vertical" onFinish={login} requiredMark={false} className="login-form" initialValues={{ environment: 'test' }}>
            <Form.Item name="environment" label="数据库环境">
              <Segmented
                block
                options={[{ label: '测试数据库', value: 'test' }, { label: '生产数据库', value: 'production' }]}
                onChange={setLoginEnvironment}
              />
            </Form.Item>
            {loginEnvironment === 'production' && (
              <Alert className="environment-alert" type="warning" showIcon message="正在登录生产数据库" description="注册操作会直接写入生产数据，请确认环境选择正确。" />
            )}
            <Form.Item name="username" label="管理员账号" rules={[{ required: true, message: '请输入管理员账号' }]}>
              <Input size="large" autoComplete="username" placeholder="请输入管理员账号" />
            </Form.Item>
            <Form.Item name="password" label="管理员密码" rules={[{ required: true, message: '请输入管理员密码' }]}>
              <Input.Password size="large" autoComplete="current-password" placeholder="请输入管理员密码" />
            </Form.Item>
            <Button type="primary" htmlType="submit" size="large" block loading={loginLoading}>登录中台</Button>
          </Form>
        </Card>
      </div>
    );
  }

  const menuItems = [
    { key: 'register', icon: <UserAddOutlined />, label: '新学员注册' },
    { key: 'students', icon: <TeamOutlined />, label: '学员管理' },
    { key: 'courses', icon: <BookOutlined />, label: '课程管理' },
    { key: 'resources', icon: <DatabaseOutlined />, label: '资源管理', disabled: true },
  ];

  const registerColumns = [
    { title: '学员姓名', dataIndex: 'name' },
    { title: '注册码', dataIndex: 'code', render: (value) => <Text code>{value}</Text> },
  ];

  const studentColumns = [
    {
      title: '学员',
      dataIndex: 'name',
      render: (value, row) => (
        <div>
          <Space size={6}>
            <Text strong>{value || '未填写'}</Text>
            {row.isCurrentUser ? <Tag color="blue">我</Tag> : row.isAdmin ? <Tag color="gold">管理员</Tag> : null}
          </Space>
        </div>
      ),
    },
    { title: '账号', dataIndex: 'user', render: (value) => value || <Text type="secondary">未绑定</Text> },
    {
      title: '联系方式',
      key: 'contact',
      render: (_, row) => <div>{row.phone || row.email || <Text type="secondary">未填写</Text>}</div>,
    },
    {
      title: '课程进度',
      key: 'progress',
      width: 210,
      render: (_, row) => {
        const percent = row.totalLessons ? Math.round(row.completedLessons / row.totalLessons * 100) : 0;
        return <div><Progress percent={percent} size="small" /><Text type="secondary">{row.completedLessons} / {row.totalLessons} 节</Text></div>;
      },
    },
    {
      title: '注册码',
      dataIndex: 'code',
      render: (value, row) => (
        <Space size={4}>
          <Text code>{value || '-'}</Text>
          <Button
            type="text"
            size="small"
            icon={<CopyOutlined />}
            disabled={!value}
            title="复制注册码"
            onClick={async () => {
              await navigator.clipboard.writeText(value);
              message.success('已复制 ' + row.name + ' 的注册码');
            }}
          />
          <Button type="text" icon={<BookOutlined />} title="试听课转正" onClick={() => {
            conversionForm.setFieldsValue({ mode: 'continue', releaseMode: 'batch', batchSize: 2, startDate: dayjs(), weekdays: [] });
            setConversionStudent(row);
          }} />
        </Space>
      ),
    },
    {
      title: '密码',
      key: 'password',
      render: (_, row) => Object.prototype.hasOwnProperty.call(visiblePasswords, row.id)
        ? (
          <Space size={4}>
            <Text code>{visiblePasswords[row.id] || '未设置'}</Text>
            <Button
              type="text"
              size="small"
              icon={<EyeInvisibleOutlined />}
              title="隐藏密码"
              onClick={() => setVisiblePasswords((current) => {
                const next = { ...current };
                delete next[row.id];
                return next;
              })}
            />
          </Space>
        )
        : <Button type="link" size="small" icon={<EyeOutlined />} onClick={() => showPassword(row)}>显示</Button>,
    },
    {
      title: '操作',
      key: 'actions',
      render: (_, row) => (
        <Space size={2}>
          <Button
            type="text"
            icon={<CalendarOutlined />}
            disabled={row.isAdmin}
            title={row.isAdmin ? '管理员账号没有课程计划' : '查看课程计划'}
            onClick={() => openLessonPlan(row)}
          />
          <Button
            type="text"
            icon={<EditOutlined />}
            title="编辑学员"
            onClick={() => {
              setEditingStudent(row);
              editForm.setFieldsValue({
                name: row.name,
                user: row.user,
                phone: row.phone,
                email: row.email,
                code: row.code,
              });
            }}
          />
          <Button
            type="text"
            danger
            icon={<DeleteOutlined />}
            disabled={row.isCurrentUser || row.isAdmin}
            title={row.isCurrentUser ? '不能删除当前账号' : row.isAdmin ? '不能删除管理员账号' : '删除学员'}
            onClick={() => openDeletePreview(row)}
          />
        </Space>
      ),
    },
  ];

  const lessonPlanColumns = [
    {
      title: '课程',
      key: 'lesson',
      render: (_, row) => (
        <div>
          <Text strong>{row.lessonname || '课程 #' + row.lessonid}</Text>
          <br /><Text type="secondary">组 {row.classlevel || '-'} / 第 {row.lessonno || '-'} 课</Text>
        </div>
      ),
    },
    {
      title: '开放日期',
      dataIndex: 'starttime',
      width: 140,
      render: (value) => value ? dayjs.unix(value).format('YYYY-MM-DD') : '-',
    },
    { title: '预习', dataIndex: 'precomplete', width: 90, render: (value) => <Tag color={value ? 'green' : 'default'}>{value ? '已完成' : '未完成'}</Tag> },
    { title: '课程', dataIndex: 'complete', width: 90, render: (value) => <Tag color={value ? 'green' : 'default'}>{value ? '已完成' : '未完成'}</Tag> },
    {
      title: '操作',
      width: 90,
      render: (_, row) => (
        <Button type="link" onClick={() => {
          setEditingPlannedLesson(row);
          lessonPlanForm.setFieldsValue({
            startDate: row.starttime ? dayjs.unix(row.starttime) : dayjs(),
            precomplete: row.precomplete,
            complete: row.complete,
          });
        }}>调整</Button>
      ),
    },
  ];

  const courseColumns = [
    { title: '课程名称', dataIndex: 'lessonname', render: (value) => <Text strong>{value}</Text> },
    { title: '课程组', dataIndex: 'classlevel', width: 120 },
    { title: '课次', dataIndex: 'lessonno', width: 120 },
    { title: '关联学员', dataIndex: 'studentCount', width: 120, render: (value) => value + ' 位' },
    {
      title: '操作',
      key: 'actions',
      width: 100,
      render: (_, row) => (
        <Button
          type="link"
          icon={<EditOutlined />}
          onClick={() => {
            setEditingCourse(row);
            courseEditForm.setFieldsValue({
              lessonname: row.lessonname,
              classlevel: row.classlevel,
              lessonno: row.lessonno,
            });
          }}
        >编辑</Button>
      ),
    },
  ];

  return (
    <Layout className="dashboard-layout">
      <Sider width={232} breakpoint="lg" collapsedWidth="0" className="dashboard-sider">
        <div className="sidebar-brand"><div className="brand-mark">C</div><div><strong>Compass Kids</strong><span>管理中台</span></div></div>
        <Menu theme="dark" mode="inline" selectedKeys={[activeKey]} items={menuItems} onClick={({ key }) => setActiveKey(key)} />
        <div className="sidebar-footnote">第一阶段仅接入现有注册接口，旧 Excel 和命令行流程继续保留。</div>
      </Sider>
      <Layout>
        <Header className="dashboard-header">
          <div><Text className="eyebrow">ADMIN WORKSPACE</Text><Title level={2}>{activeKey === 'students' ? '学员管理' : activeKey === 'courses' ? '课程管理' : '新学员注册'}</Title></div>
          <Space>
            <Text strong>{account}</Text>
            <Tag color={environment === 'production' ? 'red' : 'blue'}>{environment === 'production' ? '生产数据库' : '测试数据库'}</Tag>
            <Button type="text" onClick={logout}>切换数据库</Button>
            <Button type="text" icon={<LogoutOutlined />} onClick={logout}>退出</Button>
          </Space>
        </Header>
        <Content className="dashboard-content">
          <div className={environment === 'production' ? 'safe-notice production-notice' : 'safe-notice'}>
            <strong>{environment === 'production' ? '生产环境：' : '测试环境：'}</strong>
            {environment === 'production' ? '当前提交会直接写入生产数据库，请在注册前再次核对学员和课程。' : '当前操作与生产数据隔离，可用于验证注册流程。'}
          </div>
          {activeKey === 'register' && (<>
          <Card bordered={false} className="content-card">
            <Form
              form={registerForm}
              layout="vertical"
              onFinish={register}
              initialValues={{
                registrationType: 'trial',
                releaseMode: 'weekday',
                startDate: dayjs(),
                weekdays: [],
                trialCount: 1,
                batchSize: 2,
              }}
              requiredMark="optional"
            >
              <section className="form-section">
                <div className="section-title"><div><Text className="eyebrow">REGISTRATION TYPE</Text><Title level={4}>注册类型</Title></div></div>
                <Form.Item name="registrationType">
                  <Segmented
                    block
                    options={[
                      { label: '试听课', value: 'trial' },
                      { label: '长期课', value: 'longTerm' },
                    ]}
                    onChange={() => setRegistered([])}
                  />
                </Form.Item>
                <Alert
                  type={registrationType === 'trial' ? 'info' : 'success'}
                  showIcon
                  message={registrationType === 'trial' ? '试听课快速注册' : '长期课注册'}
                  description={registrationType === 'trial'
                    ? '只需选择试听节数和开始日期，试听课程会在开始日期一次开放。'
                    : '长期课会生成起始课程之后的全部课程，可按固定上课日或按周批次开放。'}
                />
              </section>

              <section className="form-section">
                <div className="section-title"><div><Text className="eyebrow">STEP 01</Text><Title level={4}>学员信息</Title></div></div>
                <Form.Item name="students" label="学员姓名" rules={[{ required: true, message: '请输入学员姓名' }]} extra="每行填写一位学员，可批量注册。">
                  <Input.TextArea rows={4} placeholder={'例如：\nCandy'} />
                </Form.Item>
              </section>

              <section className="form-section two-columns">
                <div className="section-title full-column"><div><Text className="eyebrow">STEP 02</Text><Title level={4}>起始课程</Title></div></div>
                <Form.Item name="coursePrefix" label="课程前缀" rules={[{ required: true, message: '请输入课程前缀' }]}>
                  <Input.Search
                    placeholder="例如 K2B"
                    enterButton="搜索"
                    loading={courseLoading}
                    onSearch={searchCourses}
                    onChange={() => {
                      if (courses.length) {
                        setCourses([]);
                        registerForm.setFieldValue('startCourse', undefined);
                      }
                    }}
                  />
                </Form.Item>
                <Form.Item name="startCourse" label="选择课程" rules={[{ required: true, message: '请选择起始课程' }]}>
                  <Select
                    placeholder="请先搜索课程"
                    disabled={!courses.length}
                    options={courses.map((course) => ({
                      value: JSON.stringify({ group: course.classlevel, order: course.lessonno }),
                      label: course.lessonname + '（组 ' + course.classlevel + ' / 第 ' + course.lessonno + ' 课）',
                    }))}
                  />
                </Form.Item>
              </section>

              <section className="form-section two-columns">
                <div className="section-title full-column"><div><Text className="eyebrow">STEP 03</Text><Title level={4}>上课安排</Title></div></div>
                <Form.Item name="startDate" label="开始日期" rules={[{ required: true, message: '请选择开始日期' }]}><DatePicker className="field-full" /></Form.Item>
                {registrationType === 'trial' ? (
                  <Form.Item name="trialCount" label="试听课节数" rules={[{ required: true, message: '请输入试听课节数' }]} extra="从所选起始课程开始计算，并在开始日期一次开放。">
                    <InputNumber min={1} precision={0} className="field-full" />
                  </Form.Item>
                ) : (
                  <>
                    <Form.Item name="releaseMode" label="课程开放方式">
                      <Segmented
                        block
                        options={[
                          { label: '按上课日', value: 'weekday' },
                          { label: '按周批次', value: 'batch' },
                        ]}
                      />
                    </Form.Item>
                    {releaseMode === 'weekday' ? (
                      <Form.Item className="full-column" name="weekdays" label="每周上课日" rules={[{ required: true, message: '请至少选择一个上课日' }]} extra="例如一周两节课，请选择两个实际上课的日期。">
                        <Checkbox.Group
                          options={[
                            { label: '周一', value: 1 }, { label: '周二', value: 2 }, { label: '周三', value: 3 },
                            { label: '周四', value: 4 }, { label: '周五', value: 5 }, { label: '周六', value: 6 }, { label: '周日', value: 0 },
                          ]}
                        />
                      </Form.Item>
                    ) : (
                      <Form.Item name="batchSize" label="每周开放节数" rules={[{ required: true, message: '请输入每周开放节数' }]} extra="每隔 7 天开放下一批课程。">
                        <InputNumber min={1} precision={0} className="field-full" />
                      </Form.Item>
                    )}
                  </>
                )}
              </section>
              <div className="form-actions"><Button type="primary" htmlType="submit" size="large" loading={registerLoading}>确认注册</Button></div>
            </Form>
          </Card>

          {registered.length > 0 && (
            <Card bordered={false} className="content-card result-card" title="注册结果" extra={<Button onClick={copyResults}>复制结果</Button>}>
              <Result status="success" title={'成功注册 ' + registered.length + ' 位学员'} subTitle="请妥善保存注册码，并通过安全渠道发送给学员。" />
              <Table rowKey="id" columns={registerColumns} dataSource={registered} pagination={false} />
            </Card>
          )}
          </>)}

          {activeKey === 'students' && (
            <>
            <Card
              bordered={false}
              className="content-card"
              title="学员列表"
              extra={
                <Space>
                  <Button
                    disabled={!selectedStudentIds.length}
                    onClick={() => {
                      batchFrequencyForm.setFieldsValue({ batchSize: 2 });
                      setBatchFrequencyOpen(true);
                    }}
                  >批量调整频率（{selectedStudentIds.length}）</Button>
                  <Input.Search
                    allowClear
                    placeholder="姓名、账号、手机号或注册码"
                    value={studentKeyword}
                    onChange={(event) => setStudentKeyword(event.target.value)}
                    onSearch={(value) => {
                      setStudentKeyword(value);
                      loadStudents(1, value);
                    }}
                    loading={studentLoading}
                    className="student-search"
                  />
                </Space>
              }
            >
              <Table
                rowKey="id"
                columns={studentColumns}
                dataSource={students}
                loading={studentLoading}
                rowSelection={{
                  selectedRowKeys: selectedStudentIds,
                  onChange: setSelectedStudentIds,
                  getCheckboxProps: (row) => ({ disabled: row.isAdmin }),
                }}
                rowClassName={(row) => row.isCurrentUser || row.isAdmin ? 'lesson-pinned-row' : ''}
                scroll={{ x: 900 }}
                pagination={{
                  current: studentPagination.page,
                  pageSize: studentPagination.pageSize,
                  total: studentPagination.total,
                  showSizeChanger: false,
                  showTotal: (total) => '共 ' + total + ' 位学员',
                  onChange: (page) => loadStudents(page),
                }}
              />
            </Card>
            <Modal
              title="批量调整课程频率"
              open={batchFrequencyOpen}
              footer={null}
              onCancel={() => setBatchFrequencyOpen(false)}
              destroyOnHidden
            >
              <Alert
                type="info"
                showIcon
                message={'已选择 ' + selectedStudentIds.length + ' 位学员'}
                description="从每位学员最近一次已放课批次开始，按新的每周节数重新排列后续课程；提交前会先显示影响范围。"
                className="environment-alert"
              />
              <Form form={batchFrequencyForm} layout="vertical" onFinish={submitBatchFrequency} preserve={false}>
                <Form.Item name="batchSize" label="每周放课节数" rules={[{ required: true, message: '请输入每周放课节数' }]}>
                  <InputNumber min={1} precision={0} className="field-full" />
                </Form.Item>
                <div className="form-actions"><Button type="primary" htmlType="submit" loading={batchFrequencyLoading}>预览调整</Button></div>
              </Form>
            </Modal>
            <Modal title={'试听课转正：' + (conversionStudent?.name || '')} open={Boolean(conversionStudent)} footer={null} onCancel={() => setConversionStudent(null)} destroyOnHidden>
              <Alert type="info" showIcon message="保留试听学习记录" description="继续模式从试听课下一节开始；重新指定模式只重建未完成课程。" className="environment-alert" />
              <Form form={conversionForm} layout="vertical" onFinish={convertStudent}>
                <Form.Item name="mode" label="转正方式"><Segmented block options={[{ label: '从试听课继续', value: 'continue' }, { label: '重新指定课程计划', value: 'reassign' }]} /></Form.Item>
                <Form.Item name="startDate" label="课程开始日期" rules={[{ required: true, message: '请选择开始日期' }]}><DatePicker className="field-full" /></Form.Item>
                <Form.Item name="releaseMode" label="放课方式"><Segmented block options={[{ label: '每周批次', value: 'batch' }, { label: '指定星期', value: 'weekday' }]} /></Form.Item>
                <Form.Item noStyle shouldUpdate={(prev, next) => prev.mode !== next.mode || prev.releaseMode !== next.releaseMode}>
                  {({ getFieldValue }) => (<>
                    {getFieldValue('mode') === 'reassign' && <Space><Form.Item name="startGroup" label="课程组" rules={[{ required: true }]}><InputNumber min={1} precision={0} /></Form.Item><Form.Item name="startOrder" label="课次" rules={[{ required: true }]}><InputNumber min={1} precision={0} /></Form.Item></Space>}
                    {getFieldValue('releaseMode') === 'batch' ? <Form.Item name="batchSize" label="每周放课节数" rules={[{ required: true }]}><InputNumber min={1} precision={0} className="field-full" /></Form.Item> : <Form.Item name="weekdays" label="放课星期" rules={[{ required: true }]}><Checkbox.Group options={[{ label: '周一', value: 1 }, { label: '周二', value: 2 }, { label: '周三', value: 3 }, { label: '周四', value: 4 }, { label: '周五', value: 5 }, { label: '周六', value: 6 }, { label: '周日', value: 0 }]} /></Form.Item>}
                  </>)}
                </Form.Item>
                <div className="form-actions"><Button type="primary" htmlType="submit" loading={conversionLoading}>确认转正</Button></div>
              </Form>
            </Modal>
            <Modal
              title={'删除学员 ' + (deletePreviewStudent?.name || '')}
              open={Boolean(deletePreviewStudent)}
              okText="确认删除并备份"
              cancelText="取消"
              okButtonProps={{ danger: true }}
              confirmLoading={deleteLoading}
              onOk={deleteStudent}
              onCancel={() => { setDeletePreviewStudent(null); setDeletePreview(null); }}
              destroyOnHidden
            >
              <Alert
                type="warning"
                showIcon
                message="请核对完整影响范围"
                description="删除前会备份学员、课程计划和学习记录；确认后学员将从当前数据库移除。"
                className="environment-alert"
              />
              {deletePreviewLoading ? <Text>正在读取删除范围...</Text> : deletePreview && (
                <>
                  <Card size="small" className="environment-alert">
                    <Space wrap>
                      <Text>总课程：<strong>{deletePreview.stats.totalLessons}</strong></Text>
                      <Text>未完成：<strong>{deletePreview.stats.unfinishedLessons}</strong></Text>
                      <Text>学习记录：<strong>{deletePreview.stats.userview}</strong></Text>
                      <Text>课程记录：<strong>{deletePreview.stats.userlesson}</strong></Text>
                      <Text>成员路径：<strong>{deletePreview.stats.memberPaths}</strong></Text>
                    </Space>
                  </Card>
                  <Table
                    size="small"
                    rowKey="group"
                    pagination={false}
                    dataSource={deletePreview.stats.groups}
                    columns={[
                      { title: '课程组', dataIndex: 'group' },
                      { title: '课程数', dataIndex: 'total' },
                      { title: '未完成', dataIndex: 'unfinished' },
                    ]}
                  />
                  <Form form={deleteConfirmForm} layout="vertical" preserve={false}>
                    <Form.Item
                      name="confirmName"
                      label={'输入学员姓名“' + deletePreviewStudent.name + '”确认'}
                      rules={[
                        { required: true, message: '请输入学员姓名' },
                        { validator: (_, value) => value === deletePreviewStudent.name ? Promise.resolve() : Promise.reject(new Error('姓名不匹配')) },
                      ]}
                    ><Input /></Form.Item>
                  </Form>
                </>
              )}
            </Modal>
            <Modal
              title={editingStudent?.isCurrentUser ? '编辑当前账号' : '编辑学员'}
              open={Boolean(editingStudent)}
              okText="保存"
              cancelText="取消"
              confirmLoading={editLoading}
              onOk={saveStudent}
              onCancel={() => setEditingStudent(null)}
              destroyOnHidden
            >
              <Form form={editForm} layout="vertical" preserve={false}>
                <Form.Item name="name" label="姓名" rules={[{ required: true, message: '请输入姓名' }]}><Input /></Form.Item>
                <Form.Item name="user" label="登录账号"><Input /></Form.Item>
                <Form.Item name="phone" label="手机号"><Input /></Form.Item>
                <Form.Item name="email" label="邮箱" rules={[{ type: 'email', message: '邮箱格式不正确' }]}><Input /></Form.Item>
                <Form.Item name="code" label="注册码" rules={[{ required: true, message: '请输入注册码' }]}><Input /></Form.Item>
              </Form>
            </Modal>
            <Modal
              title={(planningStudent?.name || '') + '的课程计划'}
              open={Boolean(planningStudent)}
              footer={<Button type="primary" onClick={() => {
                planAdjustmentForm.setFieldsValue({
                  action: 'shift',
                  scope: 'future',
                  effectiveDate: dayjs(),
                  days: 7,
                  pauseDate: dayjs(),
                  resumeDate: dayjs().add(7, 'day'),
                  releaseMode: 'batch',
                  batchSize: 2,
                  weekdays: [],
                  startDate: dayjs(),
                });
                setPlanAdjustmentOpen(true);
              }}>调整课程计划</Button>}
              width={960}
              onCancel={() => {
                setPlanningStudent(null);
                setLessonPlan([]);
              }}
              destroyOnHidden
            >
              {lessonPlan.some(item => item.pinned) && (
                <Alert
                  type="info"
                  showIcon
                  message="近期课程已置顶"
                  description="蓝色课程包含未来 15 天即将开放的课程，以及最近一次已经开放的一周或一批课程。"
                  className="environment-alert"
                />
              )}
              <Card size="small" className="environment-alert">
                <Space wrap>
                  <Text>总课程：<strong>{lessonPlanStats.total}</strong></Text>
                  <Text>已完成：<strong>{lessonPlanStats.completed}</strong></Text>
                  <Text>未完成：<strong>{lessonPlanStats.unfinished}</strong></Text>
                  <Text>已完成预习：<strong>{lessonPlanStats.precompleted}</strong></Text>
                  <Progress percent={lessonPlanStats.percent} size="small" style={{ width: 180 }} />
                  <Segmented
                    value={lessonPlanFilter}
                    onChange={setLessonPlanFilter}
                    options={[
                      { label: '全部', value: 'all' },
                      { label: '未完成', value: 'unfinished' },
                      { label: '已完成', value: 'completed' },
                      { label: '预习未完成', value: 'preview-unfinished' },
                    ]}
                  />
                </Space>
              </Card>
              <Table
                rowKey="id_lessonid"
                columns={lessonPlanColumns}
                dataSource={filteredLessonPlan}
                loading={lessonPlanLoading}
                rowClassName={(row) => row.pinned ? 'lesson-pinned-row' : ''}
                pagination={{ pageSize: 10, showSizeChanger: false }}
                locale={{ emptyText: '该学员暂无课程计划' }}
              />
            </Modal>
            <Modal
              title="调整课程计划"
              open={planAdjustmentOpen}
              footer={null}
              onCancel={() => setPlanAdjustmentOpen(false)}
              destroyOnHidden
            >
              <Alert
                type="warning"
                showIcon
                message="批量调整会修改所选范围内所有课程的开放时间"
                description="默认只调整尚未开放的课程；选择全部课程时，请先确认历史课程也需要重排。"
                className="environment-alert"
              />
              <Form
                form={planAdjustmentForm}
                layout="vertical"
                onFinish={adjustLessonPlan}
                preserve={false}
              >
                <Form.Item name="action" label="调整方式">
                  <Segmented block options={[
                    { label: '整体顺延 / 提前', value: 'shift' },
                    { label: '停课 / 复课', value: 'pause' },
                    { label: '重新放课', value: 'reschedule' },
                  ]} />
                </Form.Item>
                {planAction !== 'pause' && (
                  <Form.Item name="scope" label="调整范围">
                    <Select options={[
                      { label: '仅尚未开放的课程', value: 'future' },
                      { label: '从指定日期起', value: 'fromDate' },
                      { label: '全部课程', value: 'all' },
                    ]} />
                  </Form.Item>
                )}
                {planAction !== 'pause' && planScope === 'fromDate' && (
                  <Form.Item name="effectiveDate" label="生效日期" rules={[{ required: true, message: '请选择生效日期' }]}>
                    <DatePicker className="field-full" />
                  </Form.Item>
                )}
                {planAction === 'pause' ? (
                  <>
                    <Form.Item name="pauseDate" label="停课开始日期" rules={[{ required: true, message: '请选择停课开始日期' }]}>
                      <DatePicker className="field-full" />
                    </Form.Item>
                    <Form.Item
                      name="resumeDate"
                      label="复课日期"
                      dependencies={["pauseDate"]}
                      rules={[
                        { required: true, message: '请选择复课日期' },
                        ({ getFieldValue }) => ({
                          validator(_, value) {
                            const pauseDate = getFieldValue('pauseDate');
                            if (!value || !pauseDate || value.startOf('day').isAfter(pauseDate.startOf('day'))) return Promise.resolve();
                            return Promise.reject(new Error('复课日期必须晚于停课开始日期'));
                          },
                        }),
                      ]}
                      extra="从停课开始日及之后的课程，统一顺延到复课日期。"
                    >
                      <DatePicker className="field-full" />
                    </Form.Item>
                  </>
                ) : planAction === 'shift' ? (
                  <Form.Item
                    name="days"
                    label="调整天数"
                    rules={[{ required: true, message: '请输入调整天数' }]}
                    extra="正数表示顺延，负数表示提前。例如 7 表示顺延一周，-2 表示提前两天。"
                  >
                    <InputNumber precision={0} className="field-full" />
                  </Form.Item>
                ) : (
                  <>
                    <Form.Item name="startDate" label="重新放课开始日期" rules={[{ required: true, message: '请选择开始日期' }]}>
                      <DatePicker className="field-full" />
                    </Form.Item>
                    <Form.Item name="releaseMode" label="放课模式">
                      <Segmented block options={[
                        { label: '每周批次', value: 'batch' },
                        { label: '指定星期', value: 'weekday' },
                      ]} />
                    </Form.Item>
                    {planReleaseMode === 'batch' ? (
                      <Form.Item name="batchSize" label="每周放课节数" rules={[{ required: true, message: '请输入每周放课节数' }]}>
                        <InputNumber min={1} precision={0} className="field-full" />
                      </Form.Item>
                    ) : (
                      <Form.Item name="weekdays" label="放课星期" rules={[{ required: true, message: '请至少选择一个星期' }]}>
                        <Checkbox.Group options={[
                          { label: '周一', value: 1 }, { label: '周二', value: 2 }, { label: '周三', value: 3 },
                          { label: '周四', value: 4 }, { label: '周五', value: 5 }, { label: '周六', value: 6 }, { label: '周日', value: 0 },
                        ]} />
                      </Form.Item>
                    )}
                  </>
                )}
                <div className="form-actions"><Button type="primary" htmlType="submit" loading={planAdjustmentLoading}>确认调整</Button></div>
              </Form>
            </Modal>
            <Modal
              title="调整课程计划"
              open={Boolean(editingPlannedLesson)}
              okText="保存"
              cancelText="取消"
              confirmLoading={lessonPlanSaving}
              onOk={savePlannedLesson}
              onCancel={() => setEditingPlannedLesson(null)}
              destroyOnHidden
            >
              <Form form={lessonPlanForm} layout="vertical" preserve={false}>
                <Form.Item label="课程"><Input value={editingPlannedLesson?.lessonname || ''} disabled /></Form.Item>
                <Form.Item name="startDate" label="开放日期" rules={[{ required: true, message: '请选择开放日期' }]}><DatePicker className="field-full" /></Form.Item>
                <Form.Item name="precomplete" valuePropName="checked"><Checkbox>预习已完成</Checkbox></Form.Item>
                <Form.Item name="complete" valuePropName="checked"><Checkbox>课程已完成</Checkbox></Form.Item>
              </Form>
            </Modal>
            </>
          )}

          {activeKey === 'courses' && (
            <>
              <Card
                bordered={false}
                className="content-card"
                title="课程列表"
                extra={
                  <Input.Search
                    allowClear
                    placeholder="搜索课程名称"
                    value={managedCourseKeyword}
                    onChange={(event) => setManagedCourseKeyword(event.target.value)}
                    onSearch={(value) => {
                      setManagedCourseKeyword(value);
                      loadManagedCourses(1, value);
                    }}
                    loading={managedCourseLoading}
                    className="student-search"
                  />
                }
              >
                <Alert
                  type="warning"
                  showIcon
                  message="课程修改会影响注册搜索和学员课程显示"
                  description="当前仅开放名称、课程组和课次编辑，不提供删除功能。"
                  className="environment-alert"
                />
                <Table
                  rowKey="lessonid"
                  columns={courseColumns}
                  dataSource={managedCourses}
                  loading={managedCourseLoading}
                  pagination={{
                    current: managedCoursePagination.page,
                    pageSize: managedCoursePagination.pageSize,
                    total: managedCoursePagination.total,
                    showSizeChanger: false,
                    showTotal: (total) => '共 ' + total + ' 节课程',
                    onChange: (page) => loadManagedCourses(page),
                  }}
                />
              </Card>
              <Modal
                title="编辑课程"
                open={Boolean(editingCourse)}
                okText="保存"
                cancelText="取消"
                confirmLoading={courseEditLoading}
                onOk={saveCourse}
                onCancel={() => setEditingCourse(null)}
                destroyOnHidden
              >
                <Form form={courseEditForm} layout="vertical" preserve={false}>
                  <Form.Item name="lessonname" label="课程名称" rules={[{ required: true, message: '请输入课程名称' }]}><Input /></Form.Item>
                  <Form.Item name="classlevel" label="课程组" rules={[{ required: true, message: '请输入课程组' }]}><InputNumber min={1} precision={0} className="field-full" /></Form.Item>
                  <Form.Item name="lessonno" label="课次" rules={[{ required: true, message: '请输入课次' }]}><InputNumber min={1} precision={0} className="field-full" /></Form.Item>
                </Form>
              </Modal>
            </>
          )}
        </Content>
      </Layout>
    </Layout>
  );
}

export default function App() {
  return <AntApp><Dashboard /></AntApp>;
}
