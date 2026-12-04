# Agendamento da Chácara

Aplicativo estático responsivo com HTML, CSS e JavaScript puro. Sem configurar o Sheets, mantenha `GOOGLE_SCRIPT_URL` vazio em `app.js`; o navegador usa `localStorage` para testes.

## Configuração do Google Sheets

1. Crie uma Planilha Google; abra **Extensões → Apps Script**.
2. Cole o código de `google-apps-script.js` e salve.
3. Implante como **Aplicativo da Web**, executando como sua conta e permitindo acesso aos usuários que precisarão usar o calendário. Autorize e copie a URL `/exec`.
4. Cole a URL na constante `GOOGLE_SCRIPT_URL` no topo de `app.js` e publique novamente o site.

O script cria a aba `Agendamentos` com as colunas ID, Data, Nome, Celular, Email, ValorTotal, ValorInicial, ValorRestante e Status. A implantação acessível publicamente permite que visitantes com o endereço consultem e alterem dados pessoais; para uso público, implemente autenticação e controle de acesso antes de armazenar dados reais.

## Deploy na Vercel

Coloque `index.html`, `style.css`, `app.js` e `vercel.json` na raiz de um repositório GitHub e importe-o na Vercel. Use deploy estático, sem comando de build e diretório de saída `.`. `google-apps-script.js` é instalado separadamente no editor Apps Script.

Datas passadas são desabilitadas; hoje e datas futuras podem ser reservadas. Cada data aceita uma reserva. O status passa automaticamente de “Sinal pago” para “Quitado” quando o saldo chega a zero.

O botão **Relatórios** abre um painel com filtro por **dia, mês ou ano**, mostrando faturamento, valores já quitados/recebidos, saldo a quitar e reservas canceladas, além do detalhamento por reserva e totais agrupados por dia ou mês. Ao cancelar, a reserva deixa de ocupar a data no calendário, mas é mantida com o status “Cancelado” para aparecer nos relatórios.