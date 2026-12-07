# Arquitetura da Base de Dados e Plano de Desenvolvimento — Sistema de Gestão de Demandas

## 1. Diagnóstico das Abas da Planilha Principal (`DEMANDAS`)

Com o envio completo da estrutura, identificamos que a planilha é dividida em **3 grupos funcionais**:

### A. Abas Históricas e Operacionais (Dados Brutos)
* **`DEMANDAS_2022` a `DEMANDAS_2026`**: Histórico anual segmentado por ano.
* **Comportamento**: O sistema web deverá gravar os novos registros prioritariamente na aba do ano vigente (`DEMANDAS_2026`, e futuramente `DEMANDAS_2027`) ou em uma aba consolidada única, mantendo a compatibilidade com a estrutura de 15 colunas já diagnosticada.

### B. Abas Auxiliares e de Apoio (Listas Suspensas e Validação)
* **`DEMANDAS_DADOS`**: Provável tabela de domínio (listas suspensas de *Solicitante*, *Classificação Original*, *Função*, *Período*, etc.).
* **`DEMANDAS_LOGRADOURO`**: Base de endereços, locais e pontos de referência vinculados aos bairros.
* **Uso no Sistema Web**: Essas abas alimentarão automaticamente os campos de seleção (`<select>`) e autopreenchimento (*autocomplete*) do formulário **Nova Demanda**, garantindo padronização e evitando erros de digitação.

### C. Abas Analíticas e de Controle (Looker Studio & Qualidade)
* **`DEMANDAS_BAIRROS_CONTAGEM`**: Tabela agregada por bairro (provavelmente alimentada por fórmulas `QUERY` ou `COUNTIFS`).
* **`DEMANDAS_AUDITORIA_DADOS`**: Aba de controle de inconsistências e possíveis duplicidades (`possiveis_duplicados`).
* **Uso no Sistema Web**: Em vez de o sistema sobrescrever essas abas, ele alimentará as abas principais, permitindo que as fórmulas originais continuem atualizando o **Looker Studio** em tempo real.

---

## 2. Estratégia de Integração (Planilha + Sistema Web + Looker Studio)

Para que a equipe possa operar com segurança e sem quebrar os painéis atuais do Looker Studio:

1. **Preservação de Colunas**: Manteremos a ordem exata das colunas originais nas abas anuais (`data` até `possiveis_duplicados`).
2. **Colunas de Auditoria do Sistema**: Adicionaremos à direita (a partir da coluna P) os metadados técnicos (`id_demanda`, `criado_em`, `criado_por`, `atualizado_em`, `atualizado_por`), que são invisíveis para o Looker Studio atual, mas essenciais para o sistema web.
3. **Trava de Duplicidade Inteligente**: No momento do cadastro via web, o Apps Script verificará automaticamente se já existe registro com a mesma `data` + `local` + `descricao` + `solicitante`, alertando o usuário antes de salvar (resolvendo a causa raiz dos 719 possíveis duplicados).
4. **Cálculo Automático de Datas e Períodos**: Ao selecionar apenas a `data` no formulário, o sistema preencherá sozinho `ano`, `mes_num`, `mes_nome` e `dia_semana`.

---

## 3. Próximo Passo: Definição do Fluxo de Entrada

Para eu gerar os arquivos finais do projeto (**`Código.gs`** para o back-end no Google Apps Script e **`Index.html`** para a interface web responsiva), confirme apenas como será a operação da equipe:

* **Cenário A (Recomendado — Híbrido Seguro):** A equipe passa a cadastrar novas demandas **pelo Sistema Web**, mas a planilha continua aberta para consultas rápidas e ajustes pontuais (o sistema cria IDs automaticamente mesmo para linhas digitadas manualmente na planilha).
* **Cenário B (Exclusivo Web):** Todo cadastro e edição passa a ser feito exclusivamente pela interface do Sistema Web, protegendo as abas de dados contra alterações acidentais.

Assim que você confirmar o cenário (e, se desejar, colar 2 ou 3 linhas de exemplo do cabeçalho de `DEMANDAS_2026` e `DEMANDAS_DADOS` para garantir 100% de precisão nos nomes das colunas), já entrego o código completo pronto para colar no Apps Script!