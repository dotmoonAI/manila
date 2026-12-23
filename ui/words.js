// Everything it says, in English and Portuguese.
const PT = {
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
export const speak = yes => { pt = yes; document.documentElement.lang = yes ? 'pt-BR' : 'en'; };
export const t = (text, values = {}) => (pt && PT[text] || text).replace(/\{(\w+)\}/g, (_, k) => values[k] ?? '');
export const count = n => new Intl.NumberFormat(pt ? 'pt-BR' : 'en').format(n);
