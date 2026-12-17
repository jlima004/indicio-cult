# EMAIL-01 — tarefas e gates propostos

Contrato: [SPEC-email](../../docs/specs/SPEC-email.md). Alternativas e riscos: [plan](./plan.md). Pesquisa inicial: 2026-11-06; revisão: 2026-12-17. **A documental e a preparação operacional específica foram autorizadas; B/C/D não autorizadas.** Caixas futuras não são autorização de execução. Owners são funções propostas, com pessoas pendentes em EMAIL-H06.

## EMAIL-01-A — contrato para adjudicação

- [x] A1 — Reconciliar baseline e fontes normativas locais.
  - Aceite: main remota igual a `11d52cf05b5a60160f00c815111838e0e474d1bf`; dependência somente foundation; conflitos N01–N03 delimitados.
  - Verificação: fetch/rev-parse, PRD/mapa/foundation/ADRs, env/http/sentry e CI/deploy lidos. Lockfile e instalação local diferenciados.
  - Owner: técnico/orquestrador. Arquivos: leitura apenas.
- [x] A2 — Pesquisar provedores e Auth com fontes oficiais públicas.
  - Aceite: Resend/Postmark/SES comparados; custos/quotas/dados/limites e incertezas datados; SMTP versus Hook justificado.
  - Verificação: registro de fontes no plano; sem contas, credenciais, SDK, DNS ou envio.
  - Owners: pesquisa provedores e segurança. Arquivos: leitura apenas.
- [x] A3 — Elaborar proposta revisável.
  - Aceite: sete fluxos mapeados; API server-only, autorização, idempotência/unknown, templates, riscos, matriz positiva/negativa e decisões humanas.
  - Verificação: rastrear pedido para SPEC-email §§1–11 e plan §§1–6.
  - Owner: orquestrador. Arquivos: somente os três documentos desta etapa.
- [x] A4 — Revisão adversarial independente e higiene documental.
  - Aceite: required findings resolvidos, fontes/links e segurança verificados; Prettier/diff-check passam.
  - Verificação: revisão sem autoria, comandos do plano §5 e escopo do diff.
  - Owner: revisor independente + orquestrador. Depende: A3. Resultado: um P2 de autorização do convite corrigido; revisor confirmou ausência de P1/P2 remanescentes. 39 URLs públicas HTTP 200 e nenhum link local ausente.
- [x] A5 — Gate externo da A original: publicar PR Draft e acompanhar o candidate HEAD.
  - Aceite: Draft contra main, SHA registrado, Codex Review solicitado, CI e resultado de revisão registrados com vínculo ao SHA.
  - Verificação: metadados da PR e checks/reviews do HEAD. Falha/pending permanece explícito, sem exceção transferida de outra tarefa.
  - Owner: orquestrador. Depende: A4. Resultado final registrado na PR por SHA, conforme plano §5, para não criar commit circular de metadados. Nenhum Ready/merge/deploy.
- [ ] A-R1 — Validar o novo candidate documental (CI e revisão vinculadas ao novo HEAD); sem transferir resultados anteriores.

Checkpoint A original (`d630176599fc5f6aacebe261fc4c96085c21e9ae`): `EMAIL01_CONTRACT_READY_FOR_HUMAN_ADJUDICATION`; CI e Codex Review passaram nesse HEAD. A revisão documental possui novo candidate e requer verificação própria. `EMAIL01_IMPLEMENTATION_NOT_AUTHORIZED` permanece.

## Preparação operacional autorizada — pré-requisito externo H07

- [x] OPS1 — Cloudflare DNS e DNSSEC validados; hospedagem preservada.
- [x] OPS2 — Resend Free, São Paulo, `mail.indiciocult.com.br` verificado; remetente configurado. DMARC `p=none`, enforcement não comprovado.
- [x] OPS3 — Chaves distintas de Sending access restritas ao domínio; Supabase Auth SMTP persistido e variáveis Coolify somente runtime de produção, não build/preview. Segredos não registrados no Git.
- [x] OPS4 — Único convite administrativo autorizado enviado pelo Supabase Auth; Resend `delivered`, recebimento em caixa de entrada Gmail confirmado pelo PO em 2026-12-17. Usuário de teste criado; link não acionado pelo agente, nenhuma alteração de senha. Registro sanitizado em SPEC-email §1, sem destinatário/token/captura.
- [x] OPS5 — Healthcheck e último deploy preservaram baseline `11d52cf05b5a60160f00c815111838e0e474d1bf`; sem deploy novo durante preparação.
- [ ] OPS6 — Decidir destinação do usuário de teste (manter ou remover com autorização específica); validar quotas efetivas, templates, MIME, redirects/PKCE, confirmação/recuperação e adapter na aplicação somente nas etapas autorizadas respectivas.

O pré-requisito H07 está cumprido. OPS1–OPS5 são evidências delimitadas, não conclusão D nem autorização para PII/envio adicional.

## Adjudicação antes de implementar

- [x] Resolver EMAIL-N01 por cumprimento do pré-requisito externo (EMAIL-H07): nenhuma exceção local. Resend/domínio verificados e Supabase/Coolify configurados antes de B.
- [ ] Ratificar aspectos residuais de EMAIL-H01/H02, EMAIL-H03–H06 e responsáveis nominais; seleção de Resend e caminho SMTP já decididos.
- [ ] Resolver N02 antes do convite e N03 antes do template ao gerente; não alterar PRD/mapa silenciosamente.
- [ ] Autorizar separadamente B, C (adapter), D (verificações complementares), novos envios/configuração real, persistência eventual e release. O convite pontual não é autorização geral.

## EMAIL-01-B — fundação testável (não autorizada)

Dependências: H07 cumprido pela preparação operacional remota, contrato local ratificado e autorização B. Testes locais isolados com fake são estratégia de validação, não exceção ao requisito de provedor/domínio.

- [ ] B1 — Contrato validado e autorização interna com fake.
  - Aceite: solicitação discriminada por template, destino/remetente aprovados e resultado seguro; dados inválidos não causam egress.
  - Verificação futura: `npm run test -- tests/unit/modules/email/contracts.test.ts tests/unit/modules/email/submission.test.ts`; T01/T02/T04/T05/T09. Os arquivos de teste são propostos, ainda inexistentes.
  - Owner: técnico. Arquivos previstos (até 5): contratos, validação, fachada, fake e teste; dividir em dois commits se separar os dois testes.
- [ ] B2 — Layout e confirmação Auth sintética.
  - Aceite: HTML/texto e placeholders Supabase, identidade aprovada, preview local; nenhum token/link real.
  - Verificação futura: `npm run test -- tests/unit/modules/email/templates.test.ts`; T01/T03/T11 e inspeção do preview sem rede.
  - Owner: técnico + PO/identidade visual. Arquivos previstos: layout, template confirmação, fixtures, teste e preview local (até 5).
- [ ] B3 — Recuperação Auth e prova de fronteira.
  - Aceite: segundo artefato Go compatível, nenhum token criado localmente; import cliente falha em build real, sem depender do mock de server-only do Vitest.
  - Verificação futura: teste focado de template, fixture de build negativo local e `npm run check`; zero SDK/credencial/envio.
  - Owner: técnico. Arquivos previstos: recuperação, teste, fixture e harness de fronteira (até 4); tooling novo exige revisão própria.

Checkpoint B: fake/renderer e testes locais aprovados; preparação remota prévia não substitui provas B/C/D. Não há consumers ativos; nenhuma prova de envio pelo backend.

## EMAIL-01-C — adapter do provedor (não autorizada)

Dependências: B aceito, EMAIL-H01/H04 ratificados no escopo C e autorização do transporte/dependência. Resend escolhido; Coolify já tem variáveis persistidas, mas a injeção/runtime e API ainda não testados. Sem autorização implícita para conta, DNS, banco ou novo e-mail real.

- [ ] C1 — Transporte selecionado e configuração privada por operação.
  - Aceite: versão/engines/licença e lockfile verificados; `EMAIL_PROVIDER`, `EMAIL_FROM` e `RESEND_API_KEY` validados server-only sem vazar valores; provider desabilitado não exige segredo no build; prefixos públicos proibidos. Auth usa credencial distinta; nenhum segredo real em testes/preview.
  - Verificação futura: mocks sem rede, testes de env/bundle, `npm run lint:runtime` e `npm run check`; T04/T06/T09.
  - Owner: técnico. Arquivos previstos: adapter, env, teste adapter, teste env e eventual package/lock em fatia separada.
- [ ] C2 — Retry limitado, identidade e indeterminação.
  - Aceite: chave/payload congelados, limites por provider, timeout/quota e janela tratados; sem failover inseguro ou persistência improvisada.
  - Verificação futura: relógio fake/mocks com casos T05–T09, incluindo quota diária, 409 distintos e crash simulado. `npm run test -- tests/unit/modules/email/provider.test.ts` (nome futuro proposto).
  - Owner: técnico + revisão segurança. Arquivos previstos: política, adapter, dois testes (até 4).

Checkpoint C: compatibilidade técnica reproduzível e mocks aprovados. Nem C nem seu CI comprovam uso real da chave, injeção no container, reputação, entrega da API ou banco remoto. A evidência DNS/SMTP pertence à preparação prévia, não à C. Se negócio exigir ledger/outbox, obter decisão e autorização próprias antes de materializar.

## EMAIL-01-D — readiness operacional (não autorizada)

Dependências: C aceito, EMAIL-H01–H06 aplicáveis resolvidos, owners designados e novas autorizações específicas de configuração/envio. Aproveitar evidências parciais pré-B, sem presumir conclusão D. Integração Auth depende do contrato/ambiente aprovado de `identity`; não cria dependência reversa de email.

- [ ] D1 — Revalidar domínio, remetente e autenticação DNS (parcialmente comprovados na preparação).
  - Aceite: conta/plano aprovados, SPF/DKIM e alinhamento DMARC demonstrados sem afetar emissores existentes; quota e contrato de dados confirmados.
  - Verificação futura: conciliar evidência DNS/provider, quota/contrato e alinhamento MIME; sem nova mutação remota nesta revisão.
  - Owner: operação + privacidade. Alterações externas somente no escopo autorizado; evidência em runbook futuro.
- [ ] D2 — Supabase SMTP e templates Auth (SMTP configurado e convite entregue; demais verificações pendentes).
  - Aceite: tipos habilitados cobertos, redirects/PKCE e prazo Supabase respeitados; MIME HTML/plain text comprovado ou conflito readjudicado antes da ativação dos fluxos de produto.
  - Verificação futura: T10/T11/T14 com destinatário de teste consentido; link expirado/reusado e falha SMTP; sem auth própria.
  - Owner: operação + técnico/identity. Arquivos previstos: artefatos Auth finais, evidência e runbook (até 4).
- [ ] D3 — Ensaio do adapter/backend, suppression, observabilidade e recuperação.
  - Aceite: injeção runtime comprovada somente após deploy autorizado; envio via API backend com autorização/orçamento próprios, aceite e recebimento separados; bounce/complaint tratados por rotina demonstrável, logs sem PII, suspensão e rollback provados. Convite SMTP prévio não substitui validação backend.
  - Verificação futura: T09/T13/T14, evidências sanitizadas vinculadas ao SHA/configuração, canal de alerta e responsáveis. T12 só se um webhook for autorizado como trabalho próprio.
  - Owner: operação + segurança + PO. Arquivos previstos: runbook, evidência e checklist operacional (até 3).

Checkpoint D: aceite humano distingue implementação/configuração/operação, registra limites residuais e autoriza eventual integração de consumers. Mock ou simples resposta HTTP não fecha EMAIL-01. Ready, merge e deploy continuam decisões explícitas posteriores.

Estados desta revisão: `EMAIL01_OPS_PREREQUISITE_MET`, `EMAIL01_IMPLEMENTATION_NOT_AUTHORIZED`, `NO_FURTHER_REAL_EMAIL_SEND`, `NO_FURTHER_REMOTE_CONFIGURATION`, `MERGE_NOT_AUTHORIZED`, `DEPLOY_NOT_AUTHORIZED`.
