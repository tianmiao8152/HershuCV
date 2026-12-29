-- 旧版本默认开放注册，保存公告时也会写入 true；清除后按新的默认值（关闭）处理，明确关闭的设置保留
UPDATE "app_setting" SET "value" = "value" - 'allowRegistration' WHERE "key" = 'site' AND "value" ->> 'allowRegistration' = 'true';
