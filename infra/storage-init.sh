#!/bin/sh
# Створює бакет у RustFS і дозволяє публічне читання файлів.
# Запускається щоразу при docker compose up; повторний запуск нічого не ламає.
set -e

echo "Чекаю на RustFS..."
until aws s3 ls >/dev/null 2>&1; do sleep 2; done

if aws s3api head-bucket --bucket "$S3_BUCKET" >/dev/null 2>&1; then
  echo "Бакет $S3_BUCKET вже існує"
else
  aws s3 mb "s3://$S3_BUCKET"
fi

sed "s/__BUCKET__/$S3_BUCKET/" /infra/bucket-policy.json > /tmp/policy.json
aws s3api put-bucket-policy --bucket "$S3_BUCKET" --policy file:///tmp/policy.json \
  || echo "Попередження: не вдалося встановити публічне читання"

echo "Сховище готове"
