FROM nginx:alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf

# 静态页面
COPY index.html lineage.html members.html tree.html memorial.html messages.html mottos.html notices.html stats.html settings.html test-api.html /usr/share/nginx/html/
COPY css/ /usr/share/nginx/html/css/
COPY js/ /usr/share/nginx/html/js/

# 数据副本：与仓库中的 data/family.json 保持一致，便于离线查看与核对。
# 族谱正文的读写走 GitHub API（见 js/github-api.js），本副本不参与业务逻辑。
# 若不希望在镜像中留有明文副本，删除下面这行并改为挂载卷：
#   docker run -v /vol2/docker/li/data:/usr/share/nginx/html/data:ro ...
COPY data/ /usr/share/nginx/html/data/

EXPOSE 80
