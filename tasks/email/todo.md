# EMAIL-01 — tarefas e gates propostos

Contrato: [SPEC-email](../../docs/specs/SPEC-email.md). Alternativas e riscos: [plan](./plan.md). Pesquisa inicial: 2026-11-06; revisão: 2026-12-17. **Histórico da etapa A.** Para a decisão posterior D20–D25, ver EMAIL-01-C abaixo. A autorização específica de B em 17/12/2026 substitui a restrição anterior somente para B1–B3. Caixas futuras não são autorização de execução. Owners são funções propostas, com pessoas pendentes em EMAIL-H06.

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

## Adjudicação registrada em A

- [x] Resolver EMAIL-N01 por cumprimento do pré-requisito externo (EMAIL-H07): nenhuma exceção local. Resend/domínio verificados e Supabase/Coolify configurados antes de B.
- [ ] Ratificar aspectos residuais de EMAIL-H01/H02, EMAIL-H03–H06 e responsáveis nominais; seleção de Resend e caminho SMTP já decididos.
- [ ] Resolver N02 antes do convite e N03 antes do template ao gerente; não alterar PRD/mapa silenciosamente.
- [ ] Autorizar separadamente B, C (adapter), D (verificações complementares), novos envios/configuração real, persistência eventual e release. O convite pontual não é autorização geral.

## EMAIL-01-B — fundação testável autorizada e implementada

Em 17/12/2026 o PO autorizou B1–B3, commits, push e uma PR Draft sobre `236ebffdf1155091b07ec3152a83cfaa0c830c5e` (PR #73 incorporada). `EMAIL01_A_COMPLETE`, `EMAIL01_OPS_PREREQUISITE_MET` e `EMAIL01_B_IMPLEMENTATION_AUTHORIZED`. H07/N01 cumpridos sem exceção. Os estados de A no plano e na SPEC são históricos. H01–H06 permanecem abertos no escopo residual.

- [x] B1 — Fachada server-only, Zod estrito e fake local. `createFakeEmail` emite provas por referência para dois principais exclusivamente sintéticos. Cada `authorize` cria uma intenção nova, válida por 60 segundos. Reutilize a mesma solicitação para recuperar o resultado durante a validade. A reserva síncrona pertence à instância e não sobrevive à perda da prova ou do processo. Divergência gera conflito e incerteza não dispara nova tentativa. Aceite não comprova entrega.
- [x] B2 — Layout em pt-BR, confirmação, HTML, texto e preview. Geração local na raiz do projeto com os valores de `src/styles/globals.css`. Não há dependência de CSS externo no e-mail.
- [x] B3 — Recuperação e prova de fronteira. Os dois artefatos de Auth usam [o placeholder gerenciado pelo Supabase](https://supabase.com/docs/guides/auth/auth-email-templates) e ficam fora de `submit`.

### Reprodução local

Node da `.nvmrc` e dependências do lockfile. O último comando exporta somente os previews sintéticos para a saída padrão.

```bash
npm run test -- tests/unit/modules/email
node tests/tooling/email-boundary.mjs
node --conditions=react-server --input-type=module -e 'import { confirmationPreview, recoveryPreview } from "./src/modules/email/server/templates/auth/index.ts"; console.log(JSON.stringify([confirmationPreview, recoveryPreview]))'
```

Validação local de B1–B3 com 57 testes aprovados (T01–T05, T09, T11 no escopo B), previews a 320 px sem requisições e build Next positivo no servidor e negativo no cliente. O controle positivo localiza o endereço sintético nos chunks do servidor e verifica sua ausência nos chunks públicos. A revisão independente sem autoria identificou essa lacuna de evidência e a leitura de código herdado em diagnósticos. Ambas corrigidas e revalidadas.

B aceita e publicada na [PR #74](https://github.com/jlima004/indicio-cult/pull/74), merge `f1c62768ba76ccff4d752a75f99022a59f17740d`. CI e deploy verificados. As exceções de timeout locais anteriores não se aplicam a C.

## EMAIL-01-C — adaptador Resend (implementação autorizada, sem ativação)

D20–D25 ratificadas pelo PO no escopo simulado. H01 e H04 limitados a C. Não há autorização para custo, conta, credencial real, envio, DNS, banco, consumer, merge ou deploy. A configuração prévia de produção não ativa o adaptador.

- [x] C1 — REST com `fetch` do Node, sem SDK ou mudança no lockfile. Verificar `EMAIL_PROVIDER`, remetente fixo e `RESEND_API_KEY` por operação. Rejeitar os prefixos `NEXT_PUBLIC_EMAIL_` e `NEXT_PUBLIC_RESEND_`. Manter o fake e os artefatos Auth separados.
- [x] C2 — Somente a prova por referência registrada pelo emissor confiável para a intenção de teste `transport-probe` v1. Um escopo de provas por intenção, sem emissor de produção nesta etapa. Reserva em memória antes do I/O, conflito para conteúdo divergente, sem persistência ou retomada após perda da prova. Limites locais de 256 KiB para a requisição e 16 KiB para a resposta.
  - Até 3 tentativas no total, 5 s por chamada e 20 s no total, incluindo espera. Jitter exponencial de base 1 s e teto 8 s. Respeitar Retry-After, validade e janela de 24 h contada conservadoramente desde a emissão com 5 s de margem. Mesmo corpo e chave, sem failover. Aceite não comprova entrega.
  - T04–T09 com relógio simulado e fetch interceptado. Executar `npm run test -- tests/unit/modules/email tests/unit/lib/env/email.test.ts` e `node tests/tooling/email-boundary.mjs`. Registrar checks locais, CI e revisão na PR por SHA. Não há garantia de deduplicação entre processos.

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

Estados históricos da revisão A: `EMAIL01_OPS_PREREQUISITE_MET`, `EMAIL01_IMPLEMENTATION_NOT_AUTHORIZED`, `NO_FURTHER_REAL_EMAIL_SEND`, `NO_FURTHER_REMOTE_CONFIGURATION`, `MERGE_NOT_AUTHORIZED`, `DEPLOY_NOT_AUTHORIZED`.
