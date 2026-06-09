# 使用 Node.js 20 LTS 作为基础镜像
FROM node:20-alpine

WORKDIR /app

# 复制依赖文件并安装
COPY package.json package-lock.json ./
RUN npm ci --only=production

# 复制源代码
COPY tsconfig.json ./
COPY src/ ./src/

# 安装全局 tsx 用于直接运行 TypeScript
RUN npm install -g tsx

# 创建输出目录
RUN mkdir -p outputs

# 设置时区
ENV TZ=Asia/Shanghai

# 默认启动定时任务（每天早上8点执行）
CMD ["tsx", "src/index.ts"]
