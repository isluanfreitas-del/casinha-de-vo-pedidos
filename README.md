# 🏡 Casinha de Vó — Central de Pedidos Express

Cardápio digital + controle de estoque atômico em tempo real + Pix Copia e Cola com valor exato + integração WhatsApp + Central do Caixa (Kanban pensado para TDAH, Modo Foco, Venda Balcão e Impressão Térmica 80 mm / 58 mm).

---

## Como testar agora no computador (Modo Demo Local)

1. Abra o terminal na pasta do projeto e rode:
   ```powershell
   npm.cmd run dev
   ```
2. Abra as abas no navegador:
   - Cardápio do aluno: `http://localhost:5173/`
   - Central do Caixa: `http://localhost:5173/caixa` (use o PIN configurado)
   - Painel da Cozinha (celular): `http://localhost:5173/cozinha`
3. Faça um pedido no cardápio, clique em **Já paguei**, escute a campainha tocar na aba `/caixa` e teste a impressão da comanda 80 mm!

---

## Como colocar no ar HOJE (5 minutos, 100% gratuito)

### Passo 1 — Banco em tempo real no Supabase (2 min)
1. Acesse [supabase.com](https://supabase.com), entre com sua conta do **GitHub** e clique em **New project**.
2. Dê o nome `casinha-de-vo`, escolha região **South America (São Paulo)** e crie.
3. No menu lateral esquerdo, abra **SQL Editor** → **New query**.
4. Cole todo o conteúdo do arquivo [`supabase/schema.sql`](supabase/schema.sql) e clique em **Run**.
   - Isso já cria todas as tabelas, funções atômicas de estoque (nunca fica negativo!), realtime e o cardápio inicial completo do Casinha de Vó.
5. Vá em **Project Settings → API** (ou **Connect**) e copie:
   - **Project URL** (`VITE_SUPABASE_URL`)
   - **anon / publishable key** (`VITE_SUPABASE_ANON_KEY`)

### Passo 2 — Publicar link público na Vercel ou Cloudflare Pages (3 min)
1. Suba esta pasta para um repositório no seu **GitHub**.
2. Acesse [vercel.com](https://vercel.com) (ou [pages.cloudflare.com](https://pages.cloudflare.com)) e entre com seu **GitHub**.
3. Clique em **Add New Project** → selecione o repositório `casinha-de-vo-pedidos`.
4. Em **Environment Variables**, adicione:
   - `VITE_SUPABASE_URL` = (URL do Supabase)
   - `VITE_SUPABASE_ANON_KEY` = (Chave anon do Supabase)
   - `VITE_CAIXA_PIN` = `2026` (ou o PIN que preferir)
5. Clique em **Deploy**. Em ~1 minuto seu link público (ex.: `casinha-de-vo.vercel.app`) estará no ar!

---

## Impressão Térmica Silenciosa no PC do Caixa (sem abrir janela do Windows)

1. Defina sua impressora térmica (80 mm) como **impressora padrão** no Windows.
2. Crie um atalho do Google Chrome na Área de Trabalho chamado **Caixa Casinha de Vó**.
3. Clique com botão direito → **Propriedades** → no campo **Destino**, adicione no final (com um espaço antes):
   ```
   --kiosk-printing https://SEU-LINK.vercel.app/caixa
   ```
4. Ao abrir por esse atalho, clicar em **Confirmar e Imprimir (F8)** já envia a comanda direto para a bobina térmica sem nenhum clique extra!

---

## Atalhos de Teclado no `/caixa` (padrão Consumer)

- `F5` — Abrir PDV / Venda Balcão (e dentro do PDV: ir para Dinheiro / Troco)
- `F6` — Confirmar e Imprimir / Finalizar e Imprimir / Reimprimir pedido aberto
- `F7` — Confirmar / Salvar venda sem imprimir
- `F3` — Abrir Cardápio & Estoque (dentro do PDV: buscar produto)
- `F4` — Abrir WhatsApp do pedido selecionado (dentro do PDV: alternar pagamento)
- `F2` — Abrir Fechamento de Caixa
- `Esc` — Fechar janela aberta / Voltar
