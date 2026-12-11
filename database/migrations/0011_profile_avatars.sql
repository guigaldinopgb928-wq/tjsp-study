-- A foto pertence ao perfil autenticado e nunca é publicada em /public.
CREATE TABLE IF NOT EXISTS profile_avatars (
  user_id CHAR(36) NOT NULL PRIMARY KEY,
  image_data MEDIUMBLOB NOT NULL,
  mime_type VARCHAR(32) NOT NULL,
  version CHAR(36) NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_profile_avatar_user FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
);
