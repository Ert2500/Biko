/* ============================================================
     js/inicializacao.js — último script a ser carregado
     Neste ponto todos os componentes já estão na página e todas
     as funções dos outros arquivos já existem. Só falta "ligar".
  ============================================================ */

/* --------------------------------- INIT --------------------------------- */
selectTab('inicial'); // começa na Página Inicial
checkSession(); // se havia um login salvo e ele ainda vale, entra sozinho
