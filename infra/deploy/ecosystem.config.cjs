module.exports = {
  apps: [
    {
      name: 'mcontrol-api',
      cwd: '/opt/mcontrol/apps/api',
      script: 'dist/main.js',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        PORT: '3001',
        HOST: '127.0.0.1',
      },
      max_memory_restart: '600M',
      time: true,
    },
    {
      name: 'mcontrol-web',
      cwd: '/opt/mcontrol/apps/web-admin',
      script: 'npm',
      args: 'run start -- -H 127.0.0.1 -p 3000',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        PORT: '3000',
      },
      max_memory_restart: '600M',
      time: true,
    },
  ],
};
