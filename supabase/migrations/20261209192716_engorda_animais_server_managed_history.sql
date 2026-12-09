-- Mantém o histórico de associações administrado exclusivamente pela API servidor.
-- A aplicação pode consultar, inserir e encerrar etapas; não pode apagar ou truncar registros.

REVOKE ALL ON TABLE public.engorda_animais
  FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE ON TABLE public.engorda_animais
  TO service_role;
