// Finds the icon for a word, in English and Portuguese. "Praia" is an umbrella, "taxes" are a receipt.
import list from './icon-list.js';

export const plain = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const paths = new Map(), index = [];
for (const line of list.split('\n')) { const [name, tags, d] = line.split('|'); paths.set(name, d); index.push([name, plain(name), tags.split(',').map(plain)]); }

// What people call their folders, and what belongs on them.
const WORDS = Object.entries({
  'download-simple': 'downloads,download,baixados,transferencias', 'file-text': 'documents,docs,documentos,papers,papeis,texts,textos', 'image': 'pictures,photos,images,fotos,imagens,pics,wallpapers,papeis de parede,screenshots,capturas de tela,capturas', 'music-notes': 'music,musicas,musica,songs,audio,sounds,sons,playlists,beats', 'film-slate': 'videos,movies,filmes,video,films,clips,series,cinema', 'desktop': 'desktop,area de trabalho,computer,computador,pc', 'house': 'home,casa,house,family home,apartment,apartamento', 'hard-drive': 'disk,drive,backup,backups,disco',
  'briefcase': 'work,trabalho,job,office,escritorio,business,empresa,clients,clientes,portfolio', 'code': 'code,codigo,projects,projetos,dev,repos,github,src,programming,programas,scripts,apps', 'graduation-cap': 'school,escola,university,faculdade,college,course,cursos,curso,study,estudos,estudo,aulas,classes', 'receipt': 'taxes,impostos,invoices,notas fiscais,receipts,recibos,bills,contas,boletos', 'bank': 'bank,banco,finance,financas,finances', 'money': 'money,dinheiro,budget,orcamento,salary,salario', 'game-controller': 'games,jogos,game,jogo,gaming,minecraft,roblox', 'airplane-tilt': 'plane,planes,airplane,aviao,travel,viagens,viagem,trips,trip,flights,voos', 'umbrella': 'beach,praia,summer,verao,vacation,vacations,holiday,holidays,ferias', 'heart': 'love,amor,favorites,favoritos,wedding,casamento', 'baby': 'baby,bebe,kids,criancas,filhos', 'users-three': 'family,familia,friends,amigos,people,pessoas,team,equipe', 'paw-print': 'pets,dog,cat,cachorro,gato,animals,animais,bichos', 'cooking-pot': 'recipes,receitas,food,comida,cooking,cozinha,kitchen', 'coffee': 'coffee,cafe,breakfast', 'book-open': 'books,livros,ebooks,reading,leitura,library,biblioteca,book,livro', 'pen-nib': 'writing,escrita,blog,drafts,rascunhos,notes,notas,anotacoes', 'palette': 'art,arte,design,drawings,desenhos,desenho,illustrations', 'camera': 'camera,camera roll,photography,fotografia,dcim', 'text-aa': 'fonts,fontes,typography', 'barbell': 'gym,academia,fitness,treino,workout,sport,esporte,esportes', 'soccer-ball': 'football,futebol,soccer', 'car': 'car,carro,cars,carros', 'first-aid-kit': 'health,saude,medical,medico,doctor,exames', 'archive': 'archive,arquivo,arquivos,old,antigos,velhos,zip', 'trash': 'trash,lixo,lixeira,junk,misc,bagunca', 'lock': 'private,privado,secret,segredo,secreto,passwords,senhas', 'gift': 'gifts,presentes,birthday,aniversario,christmas,natal,surprise', 'calendar-blank': 'calendar,calendario,events,eventos,plans,planos,agenda', 'rocket-launch': 'startup,launch,lancamento,ideas launch,space,espaco', 'lightbulb': 'ideas,ideias,idea,ideia,inspiration', 'moon-stars': 'moon,lua,night,noite,dotmoon,moonwalk', 'sun': 'sun,sol,day', 'tree': 'nature,natureza,garden,jardim,forest', 'globe-hemisphere-west': 'website,site,web,internet,sites,world,mundo', 'chat-circle': 'chats,conversas,whatsapp,messages,mensagens', 'envelope-simple': 'mail,email,emails,letters,cartas', 'microphone': 'podcast,podcasts,recordings,gravacoes,voice,voz', 'cube': '3d,models,modelos,blender', 'test-tube': 'test,tests,teste,testes,experiments,science,ciencia', 'cake': 'cake,bolo,party,festa', 'shopping-bag': 'shopping,compras,store,loja', 'identification-card': 'documents id,identity,rg,cpf,passport,passaporte,curriculo,resume,cv', 'share-network': 'public,shared,compartilhado,publico', 'file-dashed': 'templates,modelos de documento,template',
}).flatMap(([icon, words]) => words.split(',').map(w => [w, icon]));
const EXACT = new Map(WORDS);
const EMOJI = /^\p{Extended_Pictographic}/u;

/** The icon a folder with this name gets by itself, or nothing. */
export const guess = name => EXACT.get(plain(name).replace(/^\d+ /, '').replace(/ \d+$/, ''));
/** The icons that fit a word, the best first. */
export function find(word, most = 9) {
  const q = plain(word);
  if (EMOJI.test(word.trim())) return [[...new Intl.Segmenter().segment(word.trim())][0].segment];
  if (!q) return [];
  const score = new Map(), give = (name, points) => { if (paths.has(name) && points > (score.get(name) ?? 0)) score.set(name, points); };
  for (const [w, icon] of WORDS) if (w === q) give(icon, 100); else if (w.startsWith(q)) give(icon, 58 - (w.length - q.length)); else if (q.length > 3 && q.split(' ').includes(w)) give(icon, 55);
  for (const [name, spoken, tags] of index) {
    const first = spoken.split(' ')[0];
    if (spoken === q) give(name, 95);
    else if (first === q) give(name, 74 - spoken.length * .5);
    else if (spoken.startsWith(q)) give(name, 62 - spoken.length * .5);
    else if (tags.includes(q)) give(name, 52 - spoken.length * .2);
    else if (q.length > 2 && (` ${spoken}`.includes(' ' + q) || tags.some(t => t.startsWith(q)))) give(name, 30 - spoken.length * .2);
  }
  return [...score].sort((a, b) => b[1] - a[1]).slice(0, most).map(([name]) => name);
}
/** What goes inside an svg of 256 by 256. An icon can also be an emoji. */
export const inside = icon => paths.has(icon) ? `<path d="${paths.get(icon)}"/>` : icon ? `<text x="128" y="206" text-anchor="middle" font-size="214">${icon.replace(/[<&]/g, '')}</text>` : '';
export const known = icon => paths.has(icon);
