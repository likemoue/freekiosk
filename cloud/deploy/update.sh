#!/bin/sh
# Cập nhật website trên VM: kéo mã mới của main, build image gắn tag theo commit, khởi động lại.
# Chạy trong thư mục cloud/:  sh deploy/update.sh
# Quay lui về bản ngay trước (script giữ lại image của nó, xóa image của các bản cũ hơn):
#   IMAGE_TAG=<commit trước> docker compose up -d --no-build
set -eu

cd "$(dirname "$0")/.."

git pull --ff-only

IMAGE_TAG=$(git rev-parse --short=12 HEAD)
export IMAGE_TAG

# Tag của bản đang chạy, đọc trước khi thay: cập nhật xong thì đây là bản để quay lui. Bản đang hỏng thì không tính, để
# bản tốt trước nó không bị xóa
healthy_image='{{if eq .State.Health.Status "healthy"}}{{.Config.Image}}{{end}}'
previous=$(docker inspect -f "$healthy_image" "$(docker compose ps -aq api)" 2>/dev/null) || previous=
previous=${previous##*:}

# --pull: lấy bản vá mới nhất của ảnh nền đã ghim (cùng digest thì không tải lại)
docker compose build --pull
docker compose pull database

# latest luôn là bản vừa deploy, để `docker compose up -d` gõ tay hay backup.sh không quay về bản cũ
for service in migrate api web; do
  docker tag "freekiosk-manager-$service:$IMAGE_TAG" "freekiosk-manager-$service:latest"
done

docker compose up -d

echo "Đang chạy image tag $IMAGE_TAG"
docker compose ps

# `up` chờ API khỏe rồi mới xong, nên tới đây mới xóa image cũ. Không rõ bản để quay lui (lần đầu, bản trước bị hỏng,
# deploy lại đúng bản đang chạy, container tạo từ latest) thì giữ hết. Không --force: image còn container dùng thì Docker
# không cho xóa.
case "$previous" in
  "" | "$IMAGE_TAG" | *[!0-9a-f]*) exit 0 ;;
esac
for service in migrate api web; do
  for tag in $(docker image ls --format '{{.Tag}}' "freekiosk-manager-$service"); do
    image="freekiosk-manager-$service:$tag"
    case "$tag" in
      "$IMAGE_TAG" | "$previous" | *[!0-9a-f]*) ;;
      ????????????) if docker image rm "$image" >/dev/null; then echo "Đã xóa image cũ $image"; else echo "Còn giữ $image"; fi ;;
    esac
  done
done
