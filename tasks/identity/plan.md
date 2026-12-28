# Plano de entrega de identity

**IDENTITY-01-A · 20/12/2026.** O PO ratificou D40–D46 e autorizou somente uma PR documental em Draft. A [PR #77](https://github.com/jlima004/indicio-cult/pull/77) integrou esse contrato.

**IDENTITY-01-B1 · 20/12/2026.** [D47–D52](../../docs/specs/SPEC-identity.md#portfólio-e-aceite-de-rf-07) definem o marco de portfólio com custo recorrente adicional de US$ 0. A [#78](https://github.com/jlima004/indicio-cult/pull/78) integrou B1.

**C06-A · 28/12/2026.** [D208–D215](../../docs/specs/SPEC-identity.md#marcos-de-consolidação) separam a revisão da demonstração da revisão integral. Esta autorização cobre somente documentação em Draft e acompanhamento da CI.

[Decisão e alternativas](../../docs/decisions/ADR-006-identity-autenticacao-e-conta.md) · [Contrato](../../docs/specs/SPEC-identity.md) · [Tarefas e testes](todo.md)

## Sequência

```mermaid
flowchart TD
  A["A integrada"] --> B["B01 analisada"]
  B --> M["Merge autorizado de B1"]
  M --> U["Autorização de código para C01"]
  F["Foundation"] --> C["Construção isolada de RF-07"]
  E["Templates EMAIL-01-B"] --> C
  U --> C
  C --> A6["C06-A · contrato documental integrado"]
  A6 --> CP["C06-P · portfólio com autorização própria"]
  C --> CF["C06-F · aceite local integral"]
  J["Requisitos locais pendentes de C01 a C05"] --> CF
  CF --> R["H-I06 atendida para cada piloto"]
  R --> D["Piloto SMTP D2 autorizado"]
  R --> G["Configuração atestada e piloto Google autorizado"]
  D --> H["Aceite operacional de RF-07"]
  G --> H
  L["Controles hospedados comprovados"] --> H
  N["NUV-24"] --> K["Catalog"]
  K --> I["Identity como consumidor"]
  CF --> I
  I --> O["Orders"]
  N --> O
  I --> X["Integração de RF-08"]
  O --> X
  H --> P["Decisão de abertura"]
  X --> P
```

O diagrama mostra dependências relevantes, sem substituir os demais itens do [mapa](../../docs/specs/CAPABILITY-MAP.md) ou do [plano Nuvemshop](../nuvemshop/plan.md). A construção isolada precede os ensaios hospedados. A conta pode preparar interfaces locais antes da ativação. Dados reais e exposição pública dependem dos controles operacionais aplicáveis. O aceite do MVP exige ainda os demais requisitos do PRD.

## Etapas e autorização

| Etapa                    | Entradas e trabalho                                                                                                                               | Saída exigida                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| A · Documentação         | D40–D46, revisão do PRD e do grafo. Somente Markdown.                                                                                             | PR Draft, diff conferido, CI acompanhada, revisão independente e decisão humana separada para integração.                              |
| B01 · Viabilidade        | Após A, analisar recursos, limites e modelo de dados.                                                                                             | Análise concluída. H-I01 a H-I05 têm direções de desenho, sem execução de T01–T14.                                                     |
| B1 · Portfólio           | Registrar D47–D52 e revisar a precedência.                                                                                                        | PR documental em Draft. A nova precedência só vale após merge autorizado. C01 exige nova decisão.                                      |
| C · RF-07 isolado        | B1 integrada, foundation, EMAIL-01-B e autorização de código para C01.                                                                            | Entregas e lacunas no [histórico](todo.md#entregas-integradas).                                                                        |
| C06-A · Contrato         | D208–D215, base após a PR #87.                                                                                                                    | Reconciliar mapa, contrato, plano e matriz. Parar na PR documental em Draft.                                                           |
| C06-P · Portfólio        | C06-A integrada, entregas disponíveis até C05-B1 e nova autorização.                                                                              | [Provas delimitadas](todo.md#escopo-de-c06-p), P3, roteiro e limitações. Sem piloto ou consumo comercial.                              |
| C06-F · Integral         | C01 a C05 completos no alcance local, inclusive requisitos adiados.                                                                               | T01–T13 conforme a matriz integral local, T12 só sintético. Registrar lacunas hospedadas.                                              |
| D · Operação             | C06-F aceita, ambiente e configuração autorizados, permissões independentes para SMTP e para Google, H-I06 e controles de privacidade e operação. | T14 e provas hospedadas aplicáveis. Verificação de sessão, identidade, SMTP e Google com resultados separados.                         |
| E · Conta e consumidores | C06-F aceita e catalog após NUV-24, com autorização de consumidor. Manter os demais predecessores comerciais.                                     | Conta protegida com RLS e evidências de posse. Integrar pedidos após orders, preferências após newsletter e merge do carrinho em cart. |
| F · Abertura             | Fluxos obrigatórios do release demonstrados, capacidade, suporte, recuperação e decisão do PO.                                                    | Reabertura explicitamente autorizada. A conclusão de uma PR não altera essa condição.                                                  |

D e E podem ter planejamento independente. D2 é o piloto SMTP do Supabase e exige autorização própria. O transporte REST de EMAIL-01-D3 não participa da troca de identidade nem é necessário para validar D2. Magic Link e login por OTP continuam adiados. O desafio de posse de rastreio é outro contrato.

## Decisões que ainda precisam de evidência

| ID    | Quem decide                     | Questão a resolver e critério de parada                                                                                                                                                                |
| ----- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| H-I01 | Engenharia e PO                 | Provar D49 localmente com renovação, revogação, JWT residual e acesso direto. Antes do aceite operacional, repetir no ambiente autorizado e confirmar plano e custo.                                   |
| H-I02 | Engenharia, segurança e PO      | Provar D50 localmente com concorrência e falhas do contador. Abertura bloqueada até comprovar cobertura direta do Auth hospedado ou obter nova decisão expressa do PO.                                 |
| H-I03 | Responsável por identidade e PO | Simular D42 e D48, inclusive vínculo antes da prova de caixa. Atestar configuração sem segredos antes do primeiro piloto Google. Exigir prova real de vínculo e bloqueio de acesso prematuro.          |
| H-I04 | Engenharia e privacidade        | Partir de D51. Antes de C02 decidir schema, RLS, escrita, retenção de tentativas, termos e descarte de cadastros incompletos. Autorizar migração e aplicação remota separadamente.                     |
| H-I05 | Identity e email                | Validar intenção, prazos, pré-abertura, cookies e cache localmente com Mailpit. Confirmar o fluxo gerenciado em D2. Se falhar, rever EMAIL-01-B antes da ativação.                                     |
| H-I06 | PO, operação e privacidade      | Antes dos ensaios hospedados, adjudicar EMAIL-H01/H02/H05/H06 no alcance aplicável, conta segregada, autorização de tratamento, destinatário, limites, interrupção, limpeza e autoridades de retomada. |

C01 e as demais tarefas de C seguem o escopo de código autorizado. H-I03 e H-I05 orientam os testes locais de C04. As provas hospedadas ficam em D. REST D3 segue bloqueado.

O plano do Resend não identifica o plano do Supabase. Documentar opções e custo incremental antes de contratar ou alterar requisitos. Não tornar o upgrade de plano uma decisão automática.

## Passagem entre etapas

1. **Revisão de A.** Conferir links, formatação, precedência sem ciclos e invariantes de NUV-DAG-02. Não editar provas históricas. Solicitar revisão que procure perda de dependência comercial, ciclos entre módulos e autorização indevida de efeitos remotos.
2. **Antes de C.** Confirmar o SHA autorizado, ler AGENTS.md e os guias locais da versão instalada do Next. Planejar dados sintéticos e isolamento de saída. Não reutilizar produção, usuário de convite ou ambiente NUV-16. Não transportar exceções de CI ou testes de outra revisão.
3. **Validação futura.** Separar testes determinísticos, integração local e prova hospedada. Para mudanças de código, seguir os testes do repositório, build, verificação do bundle cliente e revisão de privacidade. Não registrar um cenário como aprovado com prova de outra camada.
4. **Operação.** Interromper se houver destinatário inesperado, vazamento, origem duvidosa, limite excedido ou submissão incerta. Não reenviar, trocar a chave ou mudar de canal. Rotular evidências por data, revisão, ambiente e classe de resultado. Sem tokens, identificadores de usuário, endereços ou logs brutos.
5. **Reversão.** A, B1 e C06-A são documentais. Na futura ativação, definir como suspender a origem de cadastro e novos fluxos, preservar confirmação de e-mail, bloquear exposição de dados e verificar a imagem anterior. Reverter a aplicação não reverte configurações de Auth nem revoga mensagens já entregues.

## Critérios de encerramento

Avaliar C06-P pelo resultado de cada cenário obrigatório no seu alcance e pela reprodução da demonstração. Registrar lacunas e evidências com revisão, ambiente e método. Uma falha de isolamento, autorização ou privacidade impede o aceite. A aprovação parcial não encerra a matriz integral. Retomar C05-B2 com C05-B3 antes de habilitar recuperação. C06-F exige as provas locais faltantes, inclusive recuperação e revogação após troca de senha.

RF-07 é aceito operacionalmente com autenticação por senha e Google, confirmação e recuperação demonstradas, revogação efetiva, controle de abuso e privacidade confirmados. O marco consumidor não fica pronto só com RF-07. RF-08 exige as funcionalidades próprias e as integrações do [PRD §10](../../docs/PRD.md#10-autenticação-e-conta-supabase). Nenhum desses marcos isoladamente comprova o fechamento de NUV-25.

A [prova local H-I01-B](H-I01-B.md) registra a integração de C01 e C02. H-I01 continua aberta para avaliação das evidências.
