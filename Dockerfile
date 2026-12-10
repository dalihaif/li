FROM nginx:alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf

# 静态页面
COPY index.html lineage.html members.html tree.html memorial.html messages.html mottos.html notices.html stats.html settings.html test-api.html /usr/share/nginx/html/
COPY css/ /usr/share/nginx/html/css/
COPY js/ /usr/share/nginx/html/js/

# 注意：不打包 data/ 目录
# 族谱数据通过 GitHub API 从私有仓库读取，容器内不需要也不应包含明文数据副本。
# 如需离线演示，可自行挂载 data/ 目录。

EXPOSE 80
