# Bastidores

Painel pessoal para planejar cosplays e acompanhar as datas e os gastos de eventos.

## Experimentar

Abra o arquivo index.html. Se o navegador bloquear dados de arquivos locais, execute `python -m http.server 8000` nesta pasta e abra http://localhost:8000. A demonstração inclui personagens e eventos fictícios. As alterações da demonstração ficam no navegador em que foram feitas. O banco na nuvem começa vazio.

- **Cosplays**. Escolha vários tipos e ferramentas do Inventário na ficha do cosplay. Para **Eu mesmo**, você pode vincular a estreia a um evento ou escolher uma data específica. Para **Outra pessoa**, informe o nome e use uma data específica como data-alvo. Para uma estreia em evento, **Finalizar até** usa a véspera quando ficar em branco, ou uma data anterior escolhida por você. A antecedência de produção, em dias corridos, é contada a partir da finalização. Escolha uma foto JPEG, PNG ou WebP do seu dispositivo ou informe um link HTTPS. A foto enviada é redimensionada e tem prioridade sobre o link. Dentro da ficha, adicione tarefas e mude o status delas para movê-las no quadro. Em **Dias trabalhados**, clique nas datas no calendário para marcar ou desmarcar dias, inclusive de outros meses. Clique em **Aplicar** para voltar à ficha. O prazo continua em um campo separado. Salve a ficha para guardar as alterações. Em **Custos por item**, registre o valor previsto, o que pagou e, se houver, o vencimento. Preencha a data do pagamento quando informar um gasto real. Use **Dividir um novo custo em parcelas** para gerar vencimentos mensais. O orçamento do cosplay é a soma automática dos valores previstos dos itens. O gasto real é a soma dos valores pagos.
- **Eventos**. Use o calendário mensal ou clique em um dia para cadastrar um evento. Informe local, datas, credencial e o orçamento para hospedagem, transporte, ingresso e compras no evento. Os valores dessas categorias são estimativas. Registre gastos efetivos em **Pagamentos e parcelas** com a situação **Pago**. Em **Pagamentos e parcelas**, registre boletos, estimativas e parcelas ainda a pagar. Use **Dividir em parcelas** para gerar vencimentos mensais com o valor total, inclusive juros se houver. Marque **Pago** quando quitar um item e informe a data em que pagou. A reserva cobre o orçamento que ainda falta em cada categoria ou o valor dos pagamentos pendentes, o que for maior. Em gastos no evento, ela também considera o limite informado. A tabela **Reserva por categoria** mostra o valor pago e o que falta reservar em cada categoria. A lista **A pagar no mês** agrupa por vencimento, mesmo quando o evento acontece em outro mês. Na ficha do evento, clique em um nome em **Estreias de cosplay** para abrir a ficha do projeto vinculado.

- **Finanças**. Informe quanto pode separar por mês, o saldo que já reservou e o dia em que consegue guardar. O plano reúne os vencimentos de eventos e cosplays, estima a reserva mensal e sinaliza prazos descobertos. A parte sem vencimento de um cosplay usa o início da produção ou o prazo de finalização. As estimativas de um evento seguem as datas de reserva por categoria ou, se estiverem em branco, o mês do evento. As parcelas seguem o vencimento registrado. Em **Pagamentos realizados por mês**, os gastos são agrupados pela data efetiva de pagamento. Pagamentos antigos sem data ficam em uma lista própria. Em **Total previsto por evento**, o valor reúne o evento e seus cosplays vinculados no mês do evento.

- **Inventário**. Cadastre as ferramentas que você tem com nome, quantidade, categoria, local de armazenamento e observações. A busca filtra por nome, categoria ou local.

## Levar os dados já cadastrados para a versão online

1. Na aba e no navegador em que você já usa o Bastidores, recarregue a página e abra **Backup → Baixar backup**. Guarde o arquivo JSON em uma pasta pessoal, fora do repositório GitHub.
2. Depois de publicar e entrar com a conta autorizada, abra **Backup**, selecione o arquivo e clique em **Importar dados**.
3. Compare os registros e as fotos com a versão local. Você pode repetir a importação com o mesmo arquivo. Um registro com o mesmo identificador é preservado. Mantenha a cópia local e o arquivo até conferir o acesso no celular e no PC.

## Publicar com acesso exclusivo aos registros

1. Crie um projeto no [Firebase](https://console.firebase.google.com/) e adicione um app Web. Copie a configuração pública do app para o objeto `firebase` em `config.js`. Use o `authDomain` do Firebase exibido nessa configuração.
2. Em **Authentication**, ative o provedor **Google**. Em **Settings → Authorized domains**, adicione o domínio do GitHub Pages (por exemplo, `seuusuario.github.io`, sem a pasta do projeto). Para testar a configuração da nuvem pelo servidor local, adicione também `localhost`.
3. Crie um banco **Cloud Firestore** em modo de produção. Preserve as regras restritivas enquanto configura o UID.
4. Para obter seu UID, deixe `ownerUid` vazio e entre com sua conta Google no painel por um domínio autorizado. O próprio painel mostrará o UID e encerrará essa sessão de configuração. O UID também aparece em **Authentication → Users** no Firebase.
5. Cole o UID em `ownerUid` no `config.js` e no lugar de `COLE_AQUI_O_UID_DO_PROPRIETARIO` no `firestore.rules`. Na seção **Firestore Database → Rules** do Firebase, cole o conteúdo atualizado das regras e clique em **Publish**. A regra exige a conta Google com o UID definido e vincula o acesso ao caminho dessa mesma conta.
6. Envie os arquivos do projeto ao seu repositório GitHub. Em **Settings → Pages → Build and deployment**, escolha **Deploy from a branch**, a branch `main` (ou a que você usa) e a pasta `/ (root)`. Se tiver publicado na etapa 4 para obter o UID, envie a versão atualizada do `config.js`.
7. Entre com a conta autorizada e cadastre um registro de teste. Abra o endereço em outro dispositivo e confirme que ele aparece. Em uma janela privativa, tente entrar com outra conta Google e confirme que o painel bloqueia a entrada.

Em planos comuns do GitHub Pages, o endereço e os arquivos estáticos do site são públicos. A tela de login é acessível a visitantes e o Firestore protege os registros. Use apenas a configuração pública do app Web no GitHub. Guarde credenciais administrativas fora do repositório. Fotos enviadas são guardadas com os registros do cosplay e seguem as mesmas regras de acesso. Links de capa carregam imagens dos sites que as hospedam.

[Configuração do GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [Login Google no Firebase](https://firebase.google.com/docs/auth/web/google-signin) · [Regras do Firestore](https://firebase.google.com/docs/firestore/security/rules-conditions)
