import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { requestContracts } from '../code/backend/platform/service.js';

const body = schema => ({ 'application/json': { schema } });
const reference = name => ({ $ref: '#/components/schemas/' + name });
const dictionary = properties => ({ type: 'object', properties });
const string = { type: 'string' };
const flag = { type: 'boolean' };
const number = { type: 'number' };
const maybe = name => ({ anyOf: [reference(name), { type: 'null' }] });
const list = items => ({ type: 'array', items });

const schemas = {
  Error: { ...dictionary({ error: string }), required: ['error'] },
  Ready: { ...dictionary({ ready: flag }), required: ['ready'] },
  Call: dictionary({ model: string, protocol: string, attempted: flag, ms: number, result: string, usage: maybe('Usage') }),
  Usage: dictionary({ input: number, output: number }),
  Step: dictionary({ name: string, seq: number, ms: number, status: string, start: number }),
  Trace: dictionary({ requestId: { type: 'string', format: 'uuid' }, at: number, ms: number,
    spans: list(reference('Step')), calls: list(reference('Call')) }),
  Activity: dictionary({ question: string, compare: flag, firstPage: number, revision: number, updated: number }),
  Proposal: dictionary({ job: string, status: { enum: ['pending', 'approved', 'discarded'] }, stale: flag,
    baseRevision: number, plan: dictionary({ question: string, compare: flag, firstPage: number, source: { type: 'object' } }),
    trace: reference('Trace') }),
  Watch: dictionary({ id: string, online: flag, threshold: number, count: number, expires: number,
    status: { enum: ['armed', 'queued', 'preparing'] } }),
  WatchState: dictionary({ watch: maybe('Watch'), pending: flag }),
  Workspace: dictionary({ latest: maybe('Proposal'), draft: maybe('Activity'), published: reference('Activity'),
    summary: { type: 'object' }, watch: maybe('Watch') }),
  Operations: dictionary({ summary: dictionary({ total: number, calls: number, metered: number, tokens: number,
    interventions: number, fallback: number, p95: { type: ['number', 'null'] } }),
  rows: list(reference('Trace')), limit: number, days: number }),
  Editor: dictionary({ version: string, draft: maybe('Activity'), published: reference('Activity') }),
  Cancel: dictionary({ cancelled: flag })
};

const summary = {
  '/register': '用邀请码或开班码注册', '/state': '获取会话、课程与工作台', '/login': '登录，开启验证器后需附动态码或备用码', '/recover': '使用恢复码和已启用的第二因素重设密码',
  '/factor': '设置验证器、确认动态码、更新备用码或停用验证器',
  '/logout': '退出', '/password': '修改密码', '/settings': '保存帮助与模型偏好',
  '/rooms/create': '开班', '/rooms/join': '加入班级', '/rooms/invite': '更新邀请码', '/rooms/assign': '发布或结束任务',
  '/library': '查阅课件资料', '/library/pin': '变更收藏', '/study/start': '开始、继续或复习', '/study/read': '恢复学习进度',
  '/study/submit': '提交带事件编号和版本的学习动作', '/study/return': '提交独立回访动作', '/study/cancel': '停止本人的在途讲解',
  '/study/personal/delete': '移除指定自学记录', '/study/notes': '查看本人笔记',
  '/teacher/planning': '恢复本班的备课工作区', '/teacher/plan/generate': '生成备课建议，支持事件流',
  '/teacher/plan/review': '写入课程草稿或放弃建议', '/teacher/plan/cancel': '停止在途备课',
  '/teacher/operations': '读取本班课节最近的运行记录', '/teacher/watch': '开启或撤销一次观察',
  '/teacher/watch/status': '查看观察状态', '/teacher/editor': '读取课程草稿与版本', '/teacher/design': '保存或发布课程版本',
  '/teacher/return/preview': '预览回访对象', '/teacher/return/publish': '确认布置回访', '/teacher/overview': '班级学情与讨论素材',
  '/teacher/preview': '对照介入策略', '/teacher/review': '查看本班一轮活动', '/teacher/comment': '保存教师反馈',
  '/teacher/discussion': '生成开场提示', '/teacher/export': '读取导出数据', '/health': '进程存活', '/ready': '检查课堂数据库'
};

const responses = {
  '/health': 'Ready', '/ready': 'Ready', '/teacher/watch': 'WatchState', '/teacher/watch/status': 'WatchState',
  '/teacher/operations': 'Operations', '/teacher/editor': 'Editor', '/teacher/design': 'Editor',
  '/teacher/planning': 'Workspace', '/teacher/plan/generate': 'Workspace', '/teacher/plan/review': 'Workspace',
  '/study/cancel': 'Cancel', '/teacher/plan/cancel': 'Cancel'
};

function responseFor(path) {
  const schema = responses[path] ? reference(responses[path]) : { type: 'object' };
  const content = body(schema);
  if (path === '/teacher/plan/generate') {
    content['text/event-stream'] = { schema: { type: 'string', description: 'Accept 选择事件流。step 报告执行节点，result 返回 Workspace，failed 包含 status 与 error。' } };
  }
  const headers = { 'X-Request-Id': { schema: { type: 'string', format: 'uuid' } } };
  const result = {
    200: { description: '成功', content, headers },
    default: { description: '无效请求、未登录、权限不足、冲突、限流或服务错误', content: body(reference('Error')) }
  };
  if (path === '/ready') result[503] = { description: '课堂数据库未就绪', content };
  return result;
}

function operation({ path, method, input, authenticated }) {
  if (!summary[path]) throw new Error('请为新路由补充接口说明 ' + path);
  const record = { operationId: path.slice(1).replaceAll('/', '_'), summary: summary[path],
    security: authenticated ? [{ classroom: [] }] : [], responses: responseFor(path) };
  if (method === 'POST') {
    delete input.$schema;
    record.requestBody = { required: true, content: body(input) };
  }
  return [path, { [method.toLowerCase()]: record }];
}

export function openApi() {
  const probes = ['/health', '/ready'].map(path => ({ path, method: 'GET' }));
  return {
    openapi: '3.1.1',
    info: { title: '知点课堂 API', version: '1.0.0',
      description: '部署于 /promaic。POST 从同源页面发送，使用浏览器会话。请求结构由路由 Zod 定义生成，角色、任务状态和业务规则由服务端核验。只在获准的测试班级中操作。' },
    servers: [{ url: '/promaic/api' }],
    paths: Object.fromEntries([...probes, ...requestContracts()].map(operation)),
    components: { securitySchemes: { classroom: { type: 'apiKey', in: 'cookie', name: '__Secure-edu-session-promaic' } }, schemas }
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const value = openApi();
  writeFileSync(new URL('../docs/software/openapi.json', import.meta.url), JSON.stringify(value, null, 2) + '\n');
  console.log('已生成 ' + Object.keys(value.paths).length + ' 条课堂接口说明。');
}
