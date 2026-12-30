import type { ModuleType, ResumeDocument, ResumeModule, ResumeStyle, ResumeTemplate } from '../schemas/resume'
import { DEFAULT_STYLE } from '../schemas/resume'
import { builtinTitle } from './resume'

/** 随应用提供的示例模板，内容均为虚构。管理员另外发布的模板保存在数据库。 */
export interface SampleTemplate {
  id: string
  title: string
  description: string
  tags: string[]
  document: ResumeDocument
}

const t = (zh: string, en: string) => ({ zh, en })
const NONE = t('', '')

function sample(template: ResumeTemplate, style: Partial<ResumeStyle>, modules: [ModuleType, object[]][]): ResumeDocument {
  return {
    schemaVersion: 1,
    template,
    locales: ['zh', 'en'],
    style: { ...DEFAULT_STYLE, ...style },
    modules: modules.map(([type, items]) => ({
      id: type,
      type,
      title: builtinTitle(type),
      visible: true,
      items: items.map((item, index) => ({ id: `${type}_${index + 1}`, ...(type !== 'basic' && { visible: true }), ...item }))
    }) as unknown as ResumeModule)
  }
}

const basic = (name: ReturnType<typeof t>, headline: ReturnType<typeof t>, location: ReturnType<typeof t>, user: string) => ({
  name, headline, location, phone: '138-0000-0000', email: `${user}@example.com`, website: '', links: [], avatarAssetId: null
})

export const SAMPLE_TEMPLATES: SampleTemplate[] = [
  {
    id: 'campus',
    title: '应届生',
    description: '教育与实习在前，适合校招和第一份工作',
    tags: ['校招', '简洁'],
    document: sample('simple', {}, [
      ['basic', [basic(t('林知远', 'Zhiyuan Lin'), t('软件工程应届毕业生 · 求职前端开发', 'Software Engineering Graduate · Frontend Developer'), t('杭州', 'Hangzhou'), 'zhiyuan')]],
      ['education', [{
        school: t('东湖理工大学', 'East Lake University of Technology'), major: t('软件工程', 'Software Engineering'), degree: t('本科', 'B.Eng.'),
        startDate: '2022-09', endDate: '2026-06',
        description: t('- 专业排名前 10%，连续两年获得校级奖学金\n- 主修课程：数据结构、操作系统、计算机网络、软件测试', '- Top 10% of the class; university scholarship two years in a row\n- Courses: data structures, operating systems, networking, software testing')
      }]],
      ['internship', [{
        organization: t('青橙科技', 'Orangeleaf Tech'), role: t('前端开发实习生', 'Frontend Intern'), startDate: '2025-06', endDate: '2025-09', tags: ['Vue', 'TypeScript'],
        description: t('- 参与内部表单平台开发，完成 12 个业务组件并补充单元测试\n- 将列表页改为虚拟滚动，5000 行数据的首次渲染时间从 **2.1 秒** 降到 **0.3 秒**', '- Built 12 components with unit tests for an internal form platform\n- Introduced virtual scrolling, cutting first render of a 5,000-row list from **2.1s** to **0.3s**')
      }]],
      ['project', [{
        organization: t('校园二手书平台', 'Campus Book Exchange'), role: t('项目负责人', 'Project Lead'), startDate: '2024-10', endDate: '2025-04', tags: [],
        description: t('- 带领 4 人小组完成需求调研、设计与开发，上线后累计 800 余名同学使用\n- 负责书目搜索与消息通知，编写接口文档与部署脚本', '- Led a team of four from research to launch; used by 800+ students\n- Owned search and notifications, API documentation and deployment scripts')
      }]],
      ['skills', [
        { category: t('前端', 'Frontend'), keywords: [t('Vue', 'Vue'), t('TypeScript', 'TypeScript'), t('CSS 布局', 'CSS layout')], description: NONE },
        { category: t('工具', 'Tools'), keywords: [t('Git', 'Git'), t('Vite', 'Vite'), t('Playwright', 'Playwright')], description: NONE }
      ]],
      ['award', [{ title: t('大学生程序设计竞赛 省级二等奖', 'Provincial Programming Contest, Second Prize'), issuer: NONE, date: '2024-11', description: NONE }]]
    ])
  },
  {
    id: 'engineer',
    title: '后端工程师',
    description: '突出工作成果和技术栈，适合有经验的开发者',
    tags: ['技术', '现代'],
    document: sample('modern', { themeColor: '#0f766e' }, [
      ['basic', [basic(t('周晓岚', 'Xiaolan Zhou'), t('后端工程师 · 6 年经验', 'Backend Engineer · 6 Years of Experience'), t('成都', 'Chengdu'), 'xiaolan')]],
      ['work', [
        {
          organization: t('远帆物流', 'Farsail Logistics'), role: t('高级后端工程师', 'Senior Backend Engineer'), startDate: '2023-03', endDate: 'present', tags: ['Go', 'PostgreSQL', 'Kafka'],
          description: t('- 负责运单服务拆分，日均处理 400 万条轨迹，接口 P99 延迟从 480ms 降到 **120ms**\n- 设计幂等与重试方案，重复扣费问题降为零\n- 建立值班手册和告警分级，故障平均恢复时间缩短 60%', '- Led the split of the shipment service handling 4M events a day; P99 latency fell from 480ms to **120ms**\n- Designed idempotency and retry handling that eliminated duplicate charges\n- Introduced runbooks and alert levels, cutting mean recovery time by 60%')
        },
        {
          organization: t('小麦零售', 'Wheat Retail'), role: t('后端工程师', 'Backend Engineer'), startDate: '2020-07', endDate: '2023-02', tags: ['Java', 'MySQL', 'Redis'],
          description: t('- 开发促销计算引擎，支持 20 余种优惠叠加规则\n- 主导慢查询治理，核心库 CPU 使用率下降 35%', '- Built a promotion engine supporting 20+ stackable discount rules\n- Drove slow-query cleanup, reducing primary database CPU by 35%')
        }
      ]],
      ['project', [{
        organization: t('开源任务队列', 'Open-source Task Queue'), role: t('维护者', 'Maintainer'), startDate: '2022-01', endDate: 'present', tags: ['Go'],
        description: t('基于 PostgreSQL 的轻量任务队列，支持延迟任务、优先级和失败重试。', 'A lightweight task queue on PostgreSQL with delayed jobs, priorities and retries.')
      }]],
      ['skills', [
        { category: t('语言', 'Languages'), keywords: [t('Go', 'Go'), t('Java', 'Java'), t('SQL', 'SQL')], description: NONE },
        { category: t('基础设施', 'Infrastructure'), keywords: [t('Kubernetes', 'Kubernetes'), t('Kafka', 'Kafka'), t('Prometheus', 'Prometheus')], description: NONE }
      ]],
      ['education', [{ school: t('锦城大学', 'Jincheng University'), major: t('计算机科学与技术', 'Computer Science'), degree: t('本科', 'B.Sc.'), startDate: '2016-09', endDate: '2020-06', description: NONE }]]
    ])
  },
  {
    id: 'product',
    title: '产品经理',
    description: '居中页头与双线标题，适合产品、运营和职能岗位',
    tags: ['通用', '经典'],
    document: sample('classic', { themeColor: '#7c2d12' }, [
      ['basic', [basic(t('沈嘉禾', 'Jiahe Shen'), t('产品经理 · 企业服务方向', 'Product Manager · Enterprise Software'), t('上海', 'Shanghai'), 'jiahe')]],
      ['summary', [{ heading: NONE, content: t('5 年企业软件经验，擅长把复杂流程拆成清晰的产品方案，重视数据验证与跨团队沟通。', 'Five years in enterprise software. Skilled at turning complex workflows into clear product plans, with a focus on data and cross-team communication.') }]],
      ['work', [{
        organization: t('云梯软件', 'Skyladder Software'), role: t('产品经理', 'Product Manager'), startDate: '2021-08', endDate: 'present', tags: [],
        description: t('- 负责审批与报销产品线，访谈 40 余家客户后重做移动端流程，单据平均审批时长缩短 **45%**\n- 建立需求评审和灰度发布机制，版本回滚次数由每季度 6 次降到 1 次\n- 推动开放接口上线，接入 18 家合作伙伴', '- Own approvals and expenses; redesigned the mobile flow after 40+ customer interviews, cutting approval time by **45%**\n- Set up reviews and staged rollouts, reducing rollbacks from six to one per quarter\n- Launched the open API with 18 integration partners')
      }]],
      ['education', [{ school: t('申江大学', 'Shenjiang University'), major: t('信息管理', 'Information Management'), degree: t('硕士', 'M.Sc.'), startDate: '2018-09', endDate: '2021-06', description: NONE }]],
      ['certificate', [{ title: t('项目管理专业人士认证', 'Project Management Professional'), issuer: NONE, date: '2023-05', description: NONE }]]
    ])
  },
  {
    id: 'designer',
    title: '设计师',
    description: '侧边栏展示个人信息与技能，适合设计和创意岗位',
    tags: ['设计', '创意'],
    document: sample('creative', { themeColor: '#7c3aed', sidebarColor: '#3b2a63' }, [
      ['basic', [basic(t('顾南星', 'Nanxing Gu'), t('视觉与交互设计师', 'Visual & Interaction Designer'), t('广州', 'Guangzhou'), 'nanxing')]],
      ['skills', [
        { category: t('设计', 'Design'), keywords: [t('界面设计', 'UI design'), t('设计系统', 'Design systems'), t('动效', 'Motion')], description: NONE },
        { category: t('工具', 'Tools'), keywords: [t('Figma', 'Figma'), t('After Effects', 'After Effects')], description: NONE }
      ]],
      ['award', [{ title: t('青年设计展 入选作品', 'Young Designers Exhibition, Selected Work'), issuer: NONE, date: '2024', description: NONE }]],
      ['work', [{
        organization: t('蓝鲸互动', 'Blue Whale Interactive'), role: t('高级设计师', 'Senior Designer'), startDate: '2022-04', endDate: 'present', tags: [],
        description: t('- 从零搭建覆盖 60 余个组件的设计系统，新页面设计周期缩短一半\n- 主导会员中心改版，次月续费率提升 8 个百分点', '- Built a 60+ component design system from scratch, halving design time for new pages\n- Led the membership redesign; next-month renewals rose by 8 points')
      }]],
      ['project', [{
        organization: t('城市步行地图', 'City Walking Map'), role: t('独立设计', 'Solo Designer'), startDate: '2023-06', endDate: '2023-10', tags: [],
        description: t('为老城区绘制 6 条步行路线的插画地图，印刷 3000 份并在社区中心免费发放。', 'Illustrated six walking routes through the old town; 3,000 printed copies distributed free at community centres.')
      }]],
      ['education', [{ school: t('岭南艺术学院', 'Lingnan Academy of Arts'), major: t('视觉传达设计', 'Visual Communication'), degree: t('本科', 'B.A.'), startDate: '2015-09', endDate: '2019-06', description: NONE }]]
    ])
  }
]

const zh = (text: string) => t(text, '')

/** 首页展示的简历，内容为虚构，只有中文；不出现在模板页。头像见 app/assets/images/home-avatar.webp。 */
export const HOME_SAMPLE: ResumeDocument = {
  ...sample('simple', {}, [
    ['basic', [{
      name: zh('奶娃'), headline: zh('CEO'), location: zh('Base Internet'), phone: '13888888888', email: 'naiwa@naiwa.com',
      website: 'https://github.com/tianmiao8152/HershuCV', links: [], avatarAssetId: null
    }]],
    ['education', [
      { school: zh('奶业学校'), major: zh('挤奶工'), degree: zh('专奶'), startDate: '2019-09', endDate: '2022-06', description: zh('- 在校内担任挤奶组长') },
      { school: zh('奶业大学'), major: zh('教奶员'), degree: zh('本奶'), startDate: '2022-09', endDate: '2026-06', description: zh('- 教唆他人挤奶') },
      { school: zh('奶业大学'), major: zh('自动化挤奶'), degree: zh('硕奶'), startDate: '2026-09', endDate: 'present', description: zh('- 自主创业挤奶公司') }
    ]],
    ['work', [{
      organization: zh('奶娃同城'), role: zh('情绪管理岗'), startDate: '2025-06', endDate: 'present', tags: [],
      description: zh('- 建立“一笑就有人来”响应机制，把平均响应时长压到8秒以内，夜间同样在线。')
    }]],
    ['project', [{
      organization: zh('「学步计划」'), role: zh('项目负责人'), startDate: '2025-12', endDate: '2026-06', tags: [],
      description: zh('- 目标:从扶站升级到独立行走5 米。\n-手段:每天客厅巡游30 分钟,借力沙发扶手,摔了就自己爬起来。\n- 结果:按两个月交付,累计跌倒137 次、零骨折,现已可小跑20 米。')
    }]],
    ['skills', [{ category: zh('大笑'), keywords: [zh('能肆无忌惮的大笑')], description: zh('- 哈哈哈哈哈哈哈哈哈') }]],
    ['summary', [{ heading: NONE, content: zh('- 抗压能力强：被打后大笑一分钟内恢复营业。\n- 待改进：夜里仍需一次夜奶;对“不可以”这条指令暂作参考处理。') }]]
  ]),
  locales: ['zh']
}
