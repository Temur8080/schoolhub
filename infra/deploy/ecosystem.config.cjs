module.exports = {
  apps: [
    {
      name: 'schoolhub-api',
      cwd: '/opt/schoolhub/apps/api',
      script: 'dist/main.js',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        PORT: '3101',
        HOST: '127.0.0.1',
      },
      max_memory_restart: '600M',
      time: true,
    },
    {
      name: 'schoolhub-web',
      cwd: '/opt/schoolhub/apps/web-admin',
      script: 'npm',
      args: 'run start -- -H 127.0.0.1 -p 3100',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        PORT: '3100',
      },
      max_memory_restart: '600M',
      time: true,
    },
  ],
};
