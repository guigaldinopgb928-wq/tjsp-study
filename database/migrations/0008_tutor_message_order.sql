-- Ordem estável quando usuário e assistente compartilham o mesmo milissegundo.
ALTER TABLE tutor_messages ADD COLUMN sequence_number BIGINT NOT NULL AUTO_INCREMENT UNIQUE;
