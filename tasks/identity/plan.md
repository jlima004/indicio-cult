# Plano de entrega de identity

**IDENTITY-01-A · 20/12/2026.** O PO ratificou D40–D46 e autorizou somente uma PR documental em Draft. Este plano não autoriza a execução das etapas futuras.

[Decisão e alternativas](../../docs/decisions/ADR-006-identity-autenticacao-e-conta.md) · [Contrato](../../docs/specs/SPEC-identity.md) · [Tarefas e testes](todo.md)

## Sequência

```mermaid
flowchart TD
  A["Contrato integrado e nova autorização"] --> B["Viabilidade e desenho de dados"]
  F["Foundation"] --> C["Construção isolada de RF-07"]
  E["Templates EMAIL-01-B"] --> C
  B --> C
  C --> D["Piloto SMTP D2 autorizado"]
  C --> G["Validação Google autorizada"]
  D --> H["Aceite operacional de RF-07"]
  G --> H
  N["NUV-24"] --> K["Catalog"]
  K --> I["Identity como consumidor"]
  C --> I
  I --> O["Orders"]
  N --> O
  I --> X["Integração de RF-08"]
  O --> X
  H --> P["Decisão de abertura"]
  X --> P
```

O diagrama mostra dependências relevantes, sem substituir os demais itens do [mapa](../../docs/specs/CAPABILITY-MAP.md) ou do [plano Nuvemshop](../nuvemshop/plan.md). A construção isolada precede os ensaios hospedados. A conta pode preparar interfaces locais antes da ativação. Dados reais e exposição pública dependem dos controles operacionais aplicáveis. O aceite do MVP exige ainda os demais requisitos do PRD.

## Etapas e autorização

| Etapa                    | Entradas e trabalho                                                                                                                            | Saída exigida                                                                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A · Documentação         | D40–D46, revisão do PRD e do grafo. Somente Markdown.                                                                                          | PR Draft, diff conferido, CI acompanhada, revisão independente e decisão humana separada para integração.                                                 |
| B · Viabilidade          | Após integração de A e autorização. Confirmar plano e recursos, atestação OAuth Google no Supabase conforme o mapa, limites e modelo de dados. | Decisão técnica sobre H-I01 a H-I05. Nenhum segredo em evidências. Se faltar recurso, voltar ao PO.                                                       |
| C · RF-07 isolado        | B aceita, implementação especificamente autorizada, foundation e EMAIL-01-B. Começar por casos negativos.                                      | T01–T11 e T13 em isolamento e contrato sintético T12. Identificar os casos que precisam de prova hospedada. Sem uso de contas ou credenciais de produção. |
| D · Operação             | C aceita, ambiente e configuração autorizados, permissões independentes para SMTP e para Google, H-I06 e controles de privacidade e operação.  | T14 e provas hospedadas aplicáveis. Verificação de sessão, identidade, SMTP e Google com resultados separados.                                            |
| E · Conta e consumidores | C aceita e catalog após NUV-24, com autorização de consumidor. Manter os demais predecessores comerciais.                                      | Conta protegida com RLS e evidências de posse. Integrar pedidos após orders, preferências após newsletter e merge do carrinho em cart.                    |
| F · Abertura             | Fluxos obrigatórios do release demonstrados, capacidade, suporte, recuperação e decisão do PO.                                                 | Reabertura explicitamente autorizada. A conclusão de uma PR não altera essa condição.                                                                     |

D e E podem ter planejamento independente. D2 é o piloto SMTP do Supabase e exige autorização própria. O transporte REST de EMAIL-01-D3 não participa da troca de identidade nem é necessário para validar D2. Magic Link e login por OTP continuam adiados. O desafio de posse de rastreio é outro contrato.

## Decisões que ainda precisam de evidência

| ID    | Quem decide                     | Questão a resolver e critério de parada                                                                                                                                                                            |
| ----- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| H-I01 | Engenharia e PO                 | Confirmar plano, custo e mecanismo para o prazo absoluto de 30 dias e revogação. Demonstrar bloqueio de JWT residual nos recursos privados. Não reduzir o requisito ao tempo do cookie.                            |
| H-I02 | Engenharia, segurança e PO      | Comprovar D44 com contador compartilhado e controle de chamadas diretas ao Auth. Documentar o alcance da proteção no provedor e o comportamento sob falha. Não aprovar proteção apenas por IP ou processo.         |
| H-I03 | Responsável por identidade e PO | Atestar configuração Google, vínculo gerenciado e origem confiável da prova de caixa. Modelar o caso em que o vínculo automático ocorre antes da verificação adicional. Impedir acesso prematuro inclusive direto. |
| H-I04 | Engenharia e privacidade        | Aprovar modelo mínimo, RLS, direitos de escrita, retenção de tentativas, versões de termos e destino de registros incompletos. Qualquer migração e aplicação remota exigem escopo próprio.                         |
| H-I05 | Identity e email                | Validar intenção da recuperação, cache, persistência de cookies e estratégia para leitores automáticos. Se o link gerenciado não satisfizer o contrato, revisar EMAIL-01-B antes da ativação.                      |
| H-I06 | PO, operação e privacidade      | Antes dos ensaios hospedados, adjudicar EMAIL-H01/H02/H05/H06 no alcance aplicável, conta segregada, autorização de tratamento, destinatário, limites, interrupção, limpeza e autoridades de retomada.             |

O plano do Resend não identifica o plano do Supabase. Documentar opções e custo incremental antes de contratar ou alterar requisitos. Não tornar o upgrade de plano uma decisão automática.

## Passagem entre etapas

1. **Revisão de A.** Conferir links, formatação, precedência sem ciclos e invariantes de NUV-DAG-02. Não editar provas históricas. Solicitar revisão que procure perda de dependência comercial, ciclos entre módulos e autorização indevida de efeitos remotos.
2. **Antes de C.** Confirmar o SHA autorizado, ler AGENTS.md e os guias locais da versão instalada do Next. Planejar dados sintéticos e isolamento de saída. Não reutilizar produção, usuário de convite ou ambiente NUV-16. Não transportar exceções de CI ou testes de outra revisão.
3. **Validação futura.** Separar testes determinísticos, integração local e prova hospedada. Para mudanças de código, seguir os testes do repositório, build, verificação do bundle cliente e revisão de privacidade. Não registrar um cenário como aprovado com prova de outra camada.
4. **Operação.** Interromper se houver destinatário inesperado, vazamento, origem duvidosa, limite excedido ou submissão incerta. Não reenviar, trocar a chave ou mudar de canal. Rotular evidências por data, revisão, ambiente e classe de resultado. Sem tokens, identificadores de usuário, endereços ou logs brutos.
5. **Reversão.** A etapa A é documental. Na futura ativação, definir como suspender a origem de cadastro e novos fluxos, preservar confirmação de e-mail, bloquear exposição de dados e verificar a imagem anterior. Reverter a aplicação não reverte configurações de Auth nem revoga mensagens já entregues.

## Critérios de encerramento

RF-07 é aceito operacionalmente com autenticação por senha e Google, confirmação e recuperação demonstradas, revogação efetiva, controle de abuso e privacidade confirmados. O marco consumidor não fica pronto só com RF-07. RF-08 exige as funcionalidades próprias e as integrações do [PRD §10](../../docs/PRD.md#10-autenticação-e-conta-supabase). Nenhum desses marcos isoladamente comprova o fechamento de NUV-25.
