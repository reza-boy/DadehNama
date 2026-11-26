/** Catalog of system permissions, grouped for the permission matrix UI. */
export const PERMISSION_GROUPS = [
  { key: 'dashboards', perms: ['dashboards.view', 'dashboards.upload', 'dashboards.bind', 'dashboards.publish', 'dashboards.delete', 'dashboards.admin', 'dashboards.approve'] },
  { key: 'studio', perms: ['studio.use'] },
  { key: 'datasets', perms: ['datasets.view', 'datasets.manage', 'datasets.bypass_rls'] },
  { key: 'connections', perms: ['connections.view', 'connections.manage'] },
  { key: 'etl', perms: ['etl.view', 'etl.manage', 'etl.run'] },
  { key: 'users', perms: ['users.view', 'users.manage', 'groups.manage'] },
  { key: 'roles', perms: ['roles.view', 'roles.manage'] },
  { key: 'system', perms: ['monitoring.view', 'audit.view', 'settings.manage'] },
];
export const ALL_PERMISSIONS = PERMISSION_GROUPS.flatMap((g) => g.perms);

export const DEFAULT_ROLES = [
  { name: 'مدیر سیستم', key: 'admin', description: 'دسترسی کامل به همه بخش‌های سامانه', permissions: ALL_PERMISSIONS },
  {
    name: 'مهندس داده', key: 'data_engineer', description: 'مدیریت اتصال‌ها، دیتاست‌ها و پایپ‌لاین‌های ETL',
    permissions: ['dashboards.view', 'dashboards.bind', 'datasets.view', 'datasets.manage', 'connections.view', 'connections.manage', 'etl.view', 'etl.manage', 'etl.run', 'monitoring.view'],
  },
  {
    name: 'سازنده داشبورد', key: 'builder', description: 'آپلود داشبورد، اتصال به دیتاست و انتشار',
    permissions: ['dashboards.view', 'dashboards.upload', 'dashboards.bind', 'dashboards.publish', 'dashboards.delete', 'datasets.view', 'etl.view', 'studio.use'],
  },
  { name: 'بیننده', key: 'viewer', description: 'فقط مشاهده داشبوردهای منتشرشده و به‌اشتراک‌گذاشته‌شده', permissions: ['dashboards.view'] },
];
