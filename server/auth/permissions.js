/** Catalog of system permissions, grouped for the permission matrix UI. */
export const PERMISSION_GROUPS = [
  { key: 'dashboards', perms: ['dashboards.view', 'dashboards.upload', 'dashboards.bind', 'dashboards.publish', 'dashboards.delete', 'dashboards.admin', 'dashboards.approve'] },
  { key: 'studio', perms: ['studio.use'] },
  { key: 'feedback', perms: ['feedback.manage'] },
  { key: 'datasets', perms: ['datasets.view', 'datasets.manage', 'datasets.bypass_rls'] },
  { key: 'connections', perms: ['connections.view', 'connections.manage'] },
  { key: 'etl', perms: ['etl.view', 'etl.manage', 'etl.run'] },
  { key: 'users', perms: ['users.view', 'users.manage', 'groups.manage'] },
  { key: 'roles', perms: ['roles.view', 'roles.manage'] },
  { key: 'system', perms: ['monitoring.view', 'audit.view', 'settings.manage', 'news.manage'] },
];
export const ALL_PERMISSIONS = PERMISSION_GROUPS.flatMap((g) => g.perms);

export const DEFAULT_ROLES = [
  { name: 'مدیر سیستم', key: 'admin', description: 'دسترسی کامل به همه بخش‌های سامانه', permissions: ALL_PERMISSIONS },
  {
    name: 'مهندس داده', key: 'data_engineer', description: 'مدیریت اتصال‌ها، دیتاست‌ها و پایپ‌لاین‌های ETL',
    permissions: ['dashboards.view', 'dashboards.bind', 'datasets.view', 'datasets.manage', 'connections.view', 'connections.manage', 'etl.view', 'etl.manage', 'etl.run', 'monitoring.view', 'feedback.manage'],
  },
  {
    name: 'سازنده داشبورد', key: 'builder', description: 'آپلود داشبورد، اتصال به دیتاست و انتشار',
    permissions: ['dashboards.view', 'dashboards.upload', 'dashboards.bind', 'dashboards.publish', 'dashboards.delete', 'datasets.view', 'etl.view', 'studio.use'],
  },
  {
    name: 'مدیر عملیات', key: 'ops_admin', description: 'تقریباً همه کارهای مدیریتی، به‌جز تعریف نقش‌ها و تنظیمات سامانه',
    permissions: ALL_PERMISSIONS.filter((p) => !['roles.manage', 'settings.manage', 'datasets.bypass_rls'].includes(p)),
  },
  {
    name: 'مدیر کاربران و دسترسی‌ها', key: 'user_admin', description: 'ساخت و ویرایش کاربران، گروه‌های سازمانی و دسترسی دیدن بخش‌ها',
    permissions: ['dashboards.view', 'users.view', 'users.manage', 'groups.manage', 'roles.view', 'audit.view'],
  },
  {
    name: 'تاییدکننده انتشار', key: 'approver', description: 'بررسی و تایید درخواست‌های انتشار داشبورد',
    permissions: ['dashboards.view', 'dashboards.approve', 'dashboards.publish', 'datasets.view', 'studio.use'],
  },
  {
    name: 'حکمرانی داده', key: 'data_governance', description: 'دیدن و پیگیری نظرها، ایرادها و درخواست‌های کاربران روی داشبوردها و نوشتن یادداشت تحلیلی',
    permissions: ['dashboards.view', 'datasets.view', 'feedback.manage'],
  },
  {
    name: 'پشتیبان فنی', key: 'support', description: 'مشاهده مانیتورینگ، لاگ‌ها و وضعیت اتصال‌ها و پایپ‌لاین‌ها (بدون تغییر)',
    permissions: ['dashboards.view', 'monitoring.view', 'audit.view', 'connections.view', 'datasets.view', 'etl.view'],
  },
  { name: 'بیننده', key: 'viewer', description: 'فقط مشاهده داشبوردهای منتشرشده و به‌اشتراک‌گذاشته‌شده', permissions: ['dashboards.view'] },
];
