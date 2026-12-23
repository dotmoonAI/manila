// Everything it says, in English and Portuguese.
const PT = {
  'This is {v}, the newest.': 'Esta é a {v}, a mais nova.', 'This is {v}, and {new}.': 'Esta é a {v}, e {new}.', 'there is a newer one': 'tem uma mais nova', 'Your AI {can} open your folders.': 'Sua IA {can} abrir suas pastas.', 'Your AI {cannot} open your folders.': 'Sua IA {cannot} abrir suas pastas.', 'can': 'pode', 'can’t': 'não pode',
  '{copy} and paste it where your AI app keeps its MCP servers.': '{copy} e cole onde seu app de IA guarda os servidores MCP.', '{copied} Now paste it where your AI app keeps its MCP servers.': '{copied} Agora cole onde seu app de IA guarda os servidores MCP.', 'Copy this': 'Copie isto', 'When it can, it tidies up in here while you watch, and you can undo all of it.': 'Quando ela pode, arruma tudo aqui enquanto você olha, e dá para desfazer tudo.',
  '{enter} and Moonwalk can open your folders.': '{enter}, e o Moonwalk pode abrir suas pastas.', 'Sign in': 'Entre', 'Sign in with {google} or {github}.': 'Entre com o {google} ou o {github}.', 'Go on in your browser.': 'Continue no seu navegador.', 'Nothing there? {again}': 'Nada por lá? {again}', 'Try again.': 'Tente de novo.', 'Sign out': 'Sair', 'You’re in as {who}. {exit}': 'Você entrou como {who}. {exit}', 'You’re in. {exit}': 'Você entrou. {exit}',
  'Or the AI you already use. It tidies up in here while you watch, and you can undo all of it.': 'Ou a IA que você já usa. Ela arruma tudo aqui enquanto você olha, e dá para desfazer tudo.', 'It’s your DotMoon account, the same one as in Moonwalk. Everything else in here works without it.': 'É a sua conta DotMoon, a mesma do Moonwalk. Todo o resto aqui funciona sem ela.', 'That took too long. Try again.': 'Demorou demais. Tente de novo.', 'Another app is signing in right now. Try again in a moment.': 'Outro app está entrando agora. Tente de novo daqui a pouco.', 'Sign in first.': 'Entre primeiro.',
  'Your AI made {name}.': 'Sua IA criou {name}.', 'Your AI moved {name}.': 'Sua IA moveu {name}.', 'Your AI moved {n} things.': 'Sua IA moveu {n} coisas.', 'Your AI copied {name}.': 'Sua IA copiou {name}.', 'Your AI copied {n} things.': 'Sua IA copiou {n} coisas.', 'Your AI renamed {name}.': 'Sua IA renomeou {name}.', 'Your AI threw away {name}.': 'Sua IA jogou fora {name}.', 'Your AI threw away {n} things.': 'Sua IA jogou fora {n} coisas.', 'Your AI dressed {name}.': 'Sua IA vestiu {name}.', 'There is nothing to undo.': 'Não há nada para desfazer.',
  'New Manilla': 'Manilla nova', 'You have the newest.': 'Você já tem a mais nova.', 'No internet.': 'Sem internet.', 'Bringing {v}.': 'Trazendo a {v}.', 'This is {v}.': 'Esta é a {v}.', 'That arrived broken, so I left it. Try again.': 'Chegou com defeito, então deixei pra lá. Tente de novo.', 'I can’t change my own file here. Move me to another folder.': 'Não consigo trocar meu arquivo aqui. Me mude para outra pasta.',
  'Your stuff': 'Suas coisas', 'Home': 'Início',
  '{n} things, {sort} first.': '{n} coisas, {sort} primeiro.', 'One thing.': 'Uma coisa.', 'Nothing in here yet.': 'Nada aqui ainda.',
  'newest': 'as novas', 'biggest': 'as maiores', 'folders': 'as pastas', 'A to Z': 'de A a Z', '{n} things, {sort}.': '{n} coisas, {sort}.',
  'Make a folder.': 'Criar uma pasta.', 'New folder': 'Nova pasta',
  '{n} for “{q}”.': '{n} para “{q}”.', 'Looking for “{q}”…': 'Procurando “{q}”…', 'Nothing for “{q}”.': 'Nada para “{q}”.', 'One for “{q}”.': 'Uma para “{q}”.',
  'Type what it’s for.': 'Escreva para que ela serve.', 'Nothing like that': 'Nada assim',
  'Open': 'Abrir', 'Make it yours': 'Deixar do seu jeito', 'Rename': 'Renomear', 'Copy': 'Copiar', 'Cut': 'Recortar', 'Paste': 'Colar', 'Throw away': 'Jogar fora', 'Show in the other one': 'Mostrar no Explorador',
  'Put on the desktop': 'Pôr na área de trabalho', 'It’s on your desktop.': 'Está na área de trabalho.',
  'Thrown away.': 'Foi para a lixeira.', 'Moved.': 'Movido.', 'Copied.': 'Copiado.', 'Undo': 'Desfazer', 'Undone.': 'Desfeito.',
  'There is already one with that name.': 'Já existe uma com esse nome.', 'That name doesn’t work.': 'Esse nome não dá.', 'You’re not allowed in there.': 'Você não pode entrar aí.', 'It’s gone.': 'Não está mais lá.', 'That didn’t work.': 'Não deu certo.', 'Copying…': 'Copiando…', 'Moving…': 'Movendo…', 'The disk is full.': 'O disco está cheio.', 'That one stays where it is.': 'Essa fica onde está.', 'It can’t go inside itself.': 'Ela não cabe dentro dela mesma.',
};
let pt = false;
/** Words that only a phone needs. */
export const more = words => Object.assign(PT, words);
export const speak = yes => { pt = yes; document.documentElement.lang = yes ? 'pt-BR' : 'en'; };
export const t = (text, values = {}) => (pt && PT[text] || text).replace(/\{(\w+)\}/g, (whole, k) => values[k] ?? whole);
export const count = n => new Intl.NumberFormat(pt ? 'pt-BR' : 'en').format(n);
