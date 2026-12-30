# CATALOG-01 — Tarefas e critérios de aceite

[Plano](plan.md) · [Contrato de leitura](../../docs/specs/SPEC-catalog.md#contrato-de-leitura) · [Decisão](../../docs/decisions/ADR-007-catalogo-de-portfolio.md)

## Etapa A

- [ ] Conferir a base após a PR #89, a ratificação D228–D236 e o escopo de cinco arquivos Markdown.
- [ ] Validar formatação, referências, âncoras, tabelas e grafos sem ciclos. Comparar as dependências comerciais com a base.
- [ ] Confirmar que nenhuma etapa posterior recebeu autorização, código, imagens ou fixtures.
- [ ] Conferir a única PR Draft, o commit e a execução da CI. Registrar recibo separado e aguardar o PO.

## Provas futuras de portfólio

O PO aprovou visualmente P01 e encerrou B (D251). P02 permanece parcial pelas pendências de conteúdo e mídia. P04 continua parcial até os avisos nas três páginas. P03 e P05 aguardam consolidação em G. Ver [núcleo C1](C1.md), [execução C2](C2.md) e [grade D1](D1.md). Registrar em G o ambiente, o SHA, o método, a evidência e o resultado de cada linha, distinguindo execução, simulação e inspeção. Uma prova ausente deve permanecer explícita.

| ID  | Etapa | Cenário                         | Aceite e contraprova                                                                                                                                           |
| --- | ----- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P01 | B     | Direção visual                  | Prévia desktop e mobile aprovada por página, com grade, detalhe, busca e estados intermediários. Sem aprovação, páginas aguardam                               |
| P02 | B/C   | Conteúdo                        | Registrar origem e licença de imagens, textos e medidas de exemplo. Conferir três coleções e doze peças ou ajuste visual aprovado                              |
| P03 | C/G   | Modo fechado                    | Sem configuração ou com combinação inválida, rotas ausentes, sem sugestões, imagens ou dados públicos. URL, cookie e cabeçalho não ativam a fonte              |
| P04 | C/G   | Execução local                  | Ativação explícita em loopback com aviso de demonstração nas três páginas. Zero chamadas de negócio externas. Nenhum segredo necessário                        |
| P05 | C/G   | Separação de fontes             | Simular indisponibilidade de fonte não sintética sem contato real. Nenhuma leitura dos exemplos como fallback. Após execução local, validar build padrão limpo |
| P06 | C/E   | Identidade da peça              | Resolver slug único. Recusar duplicatas e vínculos órfãos. Não derivar identidade da posição da peça. Separar falha de origem e ausência comprovada            |
| P07 | C/D/F | Visibilidade                    | Visível em descoberta. Não listada só por link direto. Oculta fora do detalhe, dos resultados e das relacionadas. Não revelar categoria oculta por herança     |
| P08 | C/D/E | Preço                           | Comparar preços exatos, promoção válida, regular ausente e valor inválido. Não apresentar preço ausente como grátis                                            |
| P09 | D     | Combinação de filtros           | Uma peça com P vermelho e G azul não pode passar em P azul. Verificar limites de preço, tema, coleção e remoção de filtros                                     |
| P10 | D     | Ordenação e página              | Curadoria, recentes e preço com empate determinístico. Conferir primeira e última páginas, botão e ausência de duplicação                                      |
| P11 | D/E   | URL e histórico                 | Recarregar, copiar URL, abrir detalhe e voltar preserva a seleção. Mudança de filtro volta ao início. Tratar parâmetros inválidos                              |
| P12 | D     | Estados                         | Diferenciar carregamento, erro e grade vazia. Permitir recuperação e limpeza. Uma origem incompleta não autoriza alegação de ausência global                   |
| P13 | E     | Apresentação                    | Galeria, ampliação, descrição alternativa, texto de 60–150 palavras, guia em cm e relacionadas sem repetição. Verificar coleção pequena                        |
| P14 | E     | Opções                          | Mudar cor, tamanho e imagem. Invalidar combinação incompatível. Opção desabilitada identificável sem cor. Não oferecer compra                                  |
| P15 | F     | Sugestões                       | Com um caractere útil, sem sugestões. Com dois, busca sem distinção de caixa e acentos. Descartar resposta atrasada                                            |
| P16 | F     | Navegação                       | Teclado, Escape, resultado vazio, link para a peça e coleção filtrada. Sem destinos fictícios                                                                  |
| P17 | G     | Responsividade e acessibilidade | Validar 320, 390, 720 e 1440 px, foco, toque, contraste e ausência de rolagem horizontal. Declarar lacunas de leitor de tela, zoom e dispositivos reais        |
| P18 | G     | Desempenho e privacidade        | Registrar medições locais, peso de imagens e limitações. Verificar `view_item` com coletor substituído e nenhuma transmissão externa                           |
| P19 | G     | Regressão                       | Preservar manutenção, páginas de sistema, autenticação e checkout convidado no alcance existente. Sem gravação comercial, banco ou envio                       |
| P20 | G     | Reprodução                      | Roteiro com ativação, dados sintéticos, resultados, encerramento e custo. Conferir isolamento em ambiente limpo e solicitar aceite humano restrito a CATALOG-P |

## Provas reservadas a CATALOG-F

Os itens seguintes dependem de NUV-24 e de autorizações próprias. Nenhuma prova P01–P20 os encerra.

- [ ] Reconciliar contrato real, paginação, cobertura, slugs estáveis, visibilidade, variantes, curadoria e disponibilidade conforme HR-04 e NUV-10.
- [ ] Demonstrar sincronização inicial, evento `product/updated`, revalidação efetiva e medição de até um minuto no percurso saudável. Registrar perda, falha, reconciliação e alerta.
- [ ] Validar dados comerciais, SEO, integrações permitidas, ergonomia e métricas no ambiente aprovado. Separar pendências dos módulos posteriores.
- [ ] Entregar as evidências pertinentes a NUV-25. Preservar as obrigações integrais de pedidos, identidade, privacidade e fechamento humano.

**Parada de CATALOG-01-A** — Draft e recibo de CI. Sem solicitação manual de revisão, promoção, merge, deploy ou início de B.
