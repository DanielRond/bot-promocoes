/** Foto, descrições e menu do bot no Telegram. Usado na instalação pelo navegador e pelo PC. */

const COMANDOS = [
  { command: "buscar", description: "Acompanhar um produto até um preço" },
  { command: "listar", description: "Ver os produtos acompanhados" },
  { command: "atualizar", description: "Buscar todos os produtos de novo" },
  { command: "mudarpreco", description: "Mudar o preço de um produto" },
  { command: "precos", description: "Ver menor preço e faixa de promoção" },
  { command: "remover", description: "Parar de acompanhar um produto" },
  { command: "resumo", description: "Ver os menores preços da semana" },
  { command: "canais", description: "Ver os canais que eu leio" },
  { command: "adicionarcanal", description: "Ler um canal novo" },
  { command: "removercanal", description: "Parar de ler um canal" },
  { command: "status", description: "Ver se está tudo funcionando" },
  { command: "exemplo", description: "Ver como é um aviso" },
  { command: "ajuda", description: "Aprender a usar" },
];

/** Devolve os métodos que falharam. Nenhum deles é essencial para o bot funcionar. */
export async function aplicarPerfil(token: string, foto: ArrayBuffer | Uint8Array | null): Promise<string[]> {
  const chamadas: [string, Record<string, unknown>][] = [
    ["setMyShortDescription", { short_description: "Aviso quando o produto que você quer aparece no preço certo." }],
    ["setMyDescription", {
      description:
        "Diga o produto e o preço máximo. Eu acompanho canais de promoção e aviso quando aparecer, com cupom e link.\n\nToque em Iniciar para ver os comandos.",
    }],
    ["setMyCommands", { commands: COMANDOS }],
  ];
  if (foto) {
    chamadas.push(["setMyProfilePhoto", {
      photo: { type: "static", photo: "attach://foto" },
      foto: new Blob([foto], { type: "image/jpeg" }),
    }]);
  }
  const falhas = await Promise.all(
    chamadas.map(async ([metodo, campos]) => {
      const corpo = new FormData();
      for (const [k, v] of Object.entries(campos)) {
        if (v instanceof Blob) corpo.append(k, v, "foto.jpg");
        else corpo.append(k, typeof v === "string" ? v : JSON.stringify(v));
      }
      try {
        const r = await fetch(`https://api.telegram.org/bot${token}/${metodo}`, {
          method: "POST", body: corpo, signal: AbortSignal.timeout(15_000),
        });
        return r.ok ? [] : [metodo];
      } catch {
        return [metodo];
      }
    }),
  );
  return falhas.flat();
}
