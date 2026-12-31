const TYPEBOT_TEMPLATES = {
  restaurante: {
    name: '🍔 Hamburgueria / Restaurante / Delivery',
    description: 'Cardápio digital, fazer pedido, endereço/taxa de entrega e falar com atendente.',
    steps: [
      {
        id: 'start',
        title: 'Menu Principal',
        isInitial: true,
        mediaUrl: '',
        message: '{saudacao}, {nome}! 🍔 Bem-vindo(a) ao *Hamburgueria & Delivery Gourmet*!\n\nComo podemos te deliciar hoje? Escolha uma opção abaixo:',
        options: [
          { key: '1', label: '📖 Ver Cardápio Digital & Preços', nextStepId: 'step_cardapio' },
          { key: '2', label: '🛵 Fazer Pedido para Entrega', nextStepId: 'step_pedido' },
          { key: '3', label: '📍 Taxa de Entrega & Bairros Atendidos', nextStepId: 'step_taxa' },
          { key: '4', label: '⏰ Horário de Funcionamento & Localização', nextStepId: 'step_horario' },
          { key: '5', label: '👤 Falar com um Atendente', nextStepId: 'step_atendente' }
        ]
      },
      {
        id: 'step_cardapio',
        title: 'Cardápio Digital',
        isInitial: false,
        keywords: ['cardapio', 'cardápio', 'preço', 'preco', 'menu'],
        message: '🍟 *Cardápio Completo Gourmet:*\n\n🍔 *Burgers Especiais:*\n- Clássico Artesanal (160g): R$ 28,90\n- Bacon Cheddar Melt: R$ 34,90\n- Triplo Smash Burger: R$ 38,90\n\n👉 Acesse nosso cardápio com fotos: https://seusite.com/cardapio',
        options: [
          { key: '1', label: 'Fazer meu pedido agora', nextStepId: 'step_pedido' },
          { key: '0', label: 'Voltar ao Menu Principal', nextStepId: 'start' }
        ]
      },
      {
        id: 'step_pedido',
        title: 'Como Fazer o Pedido',
        isInitial: false,
        isHandover: true,
        keywords: ['pedido', 'pedir', 'delivery', 'entrega'],
        message: '🛵 *Faça seu pedido em segundos:*\n\nEnvie por aqui:\n- *Item / Lanche:*\n- *Bebida:*\n- *Endereço completo:*\n- *Forma de pagamento (Pix/Cartão/Dinheiro):*\n\nAssim que enviar, um atendente já confirma seu pedido!',
        options: [
          { key: '0', label: 'Voltar ao Menu Principal', nextStepId: 'start' }
        ]
      },
      {
        id: 'step_taxa',
        title: 'Taxa de Entrega',
        isInitial: false,
        keywords: ['taxa', 'frete', 'bairro'],
        message: '📍 *Entregas e Prazos:*\n\n- Centro e Região: *R$ 5,00* (30-45 min)\n- Zona Sul / Norte: *R$ 8,00* (40-55 min)\n- *Entregas grátis* para pedidos acima de R$ 80,00!',
        options: [
          { key: '1', label: 'Fazer Pedido', nextStepId: 'step_pedido' },
          { key: '0', label: 'Voltar ao Menu Principal', nextStepId: 'start' }
        ]
      },
      {
        id: 'step_horario',
        title: 'Horário & Local',
        isInitial: false,
        keywords: ['horario', 'horário', 'endereço', 'endereco', 'aberto'],
        message: '⏰ *Horários de Atendimento:*\n- Terça a Domingo: 18h00 às 23h30\n- Segundas: Fechado\n\n📍 *Endereço:* Av. Principal, nº 1000 - Centro',
        options: [
          { key: '0', label: 'Voltar ao Menu Principal', nextStepId: 'start' }
        ]
      },
      {
        id: 'step_atendente',
        title: 'Atendente Humano',
        isInitial: false,
        isHandover: true,
        keywords: ['atendente', 'humano', 'falar com alguem'],
        message: '👤 Um de nossos atendentes já foi notificado e responderá sua mensagem em breve!',
        options: [
          { key: '0', label: 'Cancelar e voltar ao menu', nextStepId: 'start' }
        ]
      }
    ]
  },
  ecommerce: {
    name: '🛒 Loja Virtual / E-commerce / Vendas',
    description: 'Catálogo de produtos, rastreamento de compras, trocas/devoluções e vendedor humano.',
    steps: [
      {
        id: 'start',
        title: 'Menu da Loja',
        isInitial: true,
        mediaUrl: '',
        message: '{saudacao}, {nome}! 🛍️ Bem-vindo(a) à nossa loja oficial!\n\nComo podemos te ajudar hoje? Selecione uma opção:',
        options: [
          { key: '1', label: '📦 Rastrear Meu Pedido', nextStepId: 'step_rastreio' },
          { key: '2', label: '🏷️ Conhecer Produtos & Promoções', nextStepId: 'step_catalogo' },
          { key: '3', label: '🔄 Trocas, Garantia e Devoluções', nextStepId: 'step_trocas' },
          { key: '4', label: '💬 Falar com Vendedor', nextStepId: 'step_vendedor' }
        ]
      },
      {
        id: 'step_rastreio',
        title: 'Rastreio de Pedido',
        isInitial: false,
        isHandover: true,
        keywords: ['rastreio', 'rastrear', 'entrega', 'codigo'],
        message: '📦 *Rastreamento de Entrega:*\n\nInforme o seu *número de pedido* ou *CPF do comprador* logo abaixo.',
        options: [{ key: '0', label: 'Voltar ao Menu Principal', nextStepId: 'start' }]
      },
      {
        id: 'step_catalogo',
        title: 'Catálogo & Ofertas',
        isInitial: false,
        keywords: ['catalogo', 'catálogo', 'promocao', 'cupom'],
        message: '✨ *Confira nossos destaques da semana!*\n\n🔥 Use o cupom *PRIMEIRACOMPRA* para até 30% OFF.\n🌐 https://sualoja.com',
        options: [
          { key: '1', label: 'Tirar dúvidas com um consultor', nextStepId: 'step_vendedor' },
          { key: '0', label: 'Voltar ao Menu Principal', nextStepId: 'start' }
        ]
      },
      {
        id: 'step_trocas',
        title: 'Trocas e Devoluções',
        isInitial: false,
        isHandover: true,
        keywords: ['troca', 'devolucao', 'devolução', 'garantia'],
        message: '🔄 *Política de Trocas:* Você tem até 7 dias corridos após o recebimento. Envie o número do pedido e fotos do produto.',
        options: [{ key: '0', label: 'Voltar ao Menu Principal', nextStepId: 'start' }]
      },
      {
        id: 'step_vendedor',
        title: 'Consultor de Vendas',
        isInitial: false,
        isHandover: true,
        keywords: ['vendedor', 'atendente', 'humano'],
        message: '👤 Um de nossos consultores de vendas já vai te atender!',
        options: [{ key: '0', label: 'Voltar ao Menu', nextStepId: 'start' }]
      }
    ]
  },
  clinica: {
    name: '🏥 Clínica / Consultório / Salão & Barbearia',
    description: 'Agendamento de horário, especialidades/serviços, valores e endereço.',
    steps: [
      {
        id: 'start',
        title: 'Recepção / Boas-vindas',
        isInitial: true,
        mediaUrl: '',
        message: '{saudacao}, {nome}! 🩺 Bem-vindo(a) à nossa Central de Agendamentos.\n\nEscolha uma opção:',
        options: [
          { key: '1', label: '📅 Agendar ou Remarcar Consulta', nextStepId: 'step_agendamento' },
          { key: '2', label: '📋 Especialidades & Procedimentos', nextStepId: 'step_especialidades' },
          { key: '3', label: '📍 Endereço & Como Chegar', nextStepId: 'step_local' },
          { key: '4', label: '👩‍⚕️ Falar com a Recepção', nextStepId: 'step_recepcao' }
        ]
      },
      {
        id: 'step_agendamento',
        title: 'Agendamento de Horário',
        isInitial: false,
        isHandover: true,
        keywords: ['agendar', 'consulta', 'horario', 'remarcar'],
        message: '📅 *Agendamento:* Envie seu nome completo, especialidade desejada e melhor período (Manhã/Tarde).',
        options: [{ key: '0', label: 'Voltar ao Menu', nextStepId: 'start' }]
      },
      {
        id: 'step_especialidades',
        title: 'Especialidades',
        isInitial: false,
        message: '📋 *Nossos Serviços:* Consultas Gerais, Avaliações Especializadas e Exames de Rotina.',
        options: [
          { key: '1', label: 'Quero agendar', nextStepId: 'step_agendamento' },
          { key: '0', label: 'Voltar ao Menu Principal', nextStepId: 'start' }
        ]
      },
      {
        id: 'step_local',
        title: 'Endereço e Acesso',
        isInitial: false,
        keywords: ['endereco', 'endereço', 'localizacao', 'mapa'],
        message: '📍 *Onde Estamos:* Rua das Palmeiras, nº 450 - Sala 302.',
        options: [{ key: '0', label: 'Voltar ao Menu Principal', nextStepId: 'start' }]
      },
      {
        id: 'step_recepcao',
        title: 'Recepção Humana',
        isInitial: false,
        isHandover: true,
        keywords: ['recepcao', 'atendente', 'humano'],
        message: '👩‍⚕️ Um membro da nossa recepção já vai responder sua mensagem.',
        options: [{ key: '0', label: 'Voltar ao Menu', nextStepId: 'start' }]
      }
    ]
  },
  software: {
    name: '🚀 Ecossistema Elite Hub (Multi-Marcas)',
    description: 'Atendimento unificado para Elite Hub (Software), EliteTweaks, Elite Bio e Elite Coins com links reais, keywords e captura de e-mail.',
    steps: [
      {
        id: 'start',
        type: 'message',
        title: 'Menu Principal Elite Hub',
        isInitial: true,
        mediaUrl: '',
        message: '{saudacao}, {nome}! 🚀 Bem-vindo(a) à Central de Atendimento do *Ecossistema Elite Hub*.\n---\nSobre qual de nossas marcas ou serviços você deseja falar hoje?',
        options: [
          { key: '1', label: '⚡ EliteTweaks (Otimização de Windows & FPS)', nextStepId: 'step_elitetweaks' },
          { key: '2', label: '🔗 Elite Bio (Página de Links Profissional)', nextStepId: 'step_elitebio' },
          { key: '3', label: '🪙 Elite Coins (Gift Cards & Produtos Gamers)', nextStepId: 'step_elitecoins' },
          { key: '4', label: '💻 Elite Hub (Software Sob Medida & Automação)', nextStepId: 'step_elitehub' },
          { key: '5', label: '🛠️ Suporte Técnico / Financeiro / Atendente', nextStepId: 'step_suporte' }
        ]
      },
      {
        id: 'step_elitetweaks',
        type: 'message',
        title: 'EliteTweaks',
        isInitial: false,
        keywords: ['tweaks', 'elitetweaks', 'fps', 'windows', 'input lag', 'otimizacao', 'otimização'],
        message: '⚡ *EliteTweaks — Performance Pura. Zero Latência.*\n\nOtimização profunda de Windows, kernel, drivers e rede TCP/IP para gamers competitivos:\n• Até *-85% Input Lag* e *+40% Estabilidade de FPS*\n• *0ms Jitter* de rede\n\n🌐 Site e Planos: https://e-tweaks.pro/',
        options: [
          { key: '1', label: '🛠️ Suporte / Dúvida sobre minha licença', nextStepId: 'step_suporte' },
          { key: '2', label: '👤 Falar com especialista EliteTweaks', nextStepId: 'step_especialista' },
          { key: '0', label: 'Voltar ao Menu Principal', nextStepId: 'start' }
        ]
      },
      {
        id: 'step_elitebio',
        type: 'message',
        title: 'Elite Bio',
        isInitial: false,
        keywords: ['bio', 'elitebio', 'e-bio', 'link na bio', 'pagina de links', 'página de links'],
        message: '🔗 *Elite Bio — Sua Página de Links Profissional*\n\nCrie uma página personalizada, moderna e ultrarrápida (<100ms) para centralizar suas redes, mídias e produtos.\n• +15K páginas criadas | 99.9% Uptime\n\n🌐 Crie grátis agora: https://e-bio.pro/',
        options: [
          { key: '1', label: '🛠️ Suporte / Dúvida sobre minha página', nextStepId: 'step_suporte' },
          { key: '2', label: '👤 Falar com atendente Elite Bio', nextStepId: 'step_especialista' },
          { key: '0', label: 'Voltar ao Menu Principal', nextStepId: 'start' }
        ]
      },
      {
        id: 'step_elitecoins',
        type: 'message',
        title: 'Elite Coins',
        isInitial: false,
        keywords: ['coins', 'elitecoins', 'gift card', 'giftcard', 'pedido', 'compra'],
        message: '🪙 *Elite Coins — Gift Cards com Entrega Imediata 24h*\n\nEmpresa brasileira feita por gamers para gamers: entrega na hora, compra 100% segura e atendimento rápido.\n\n🌐 Acesse a loja: https://elitecoins.net/',
        options: [
          { key: '1', label: '📦 Ajuda com um pedido / pagamento', nextStepId: 'step_suporte' },
          { key: '2', label: '👤 Falar com atendente Elite Coins', nextStepId: 'step_especialista' },
          { key: '0', label: 'Voltar ao Menu Principal', nextStepId: 'start' }
        ]
      },
      {
        id: 'step_elitehub',
        type: 'message',
        title: 'Elite Hub Engenharia',
        isInitial: false,
        keywords: ['elitehub', 'software', 'sistema', 'automacao', 'automação', 'orcamento', 'orçamento'],
        message: '💻 *Elite Hub — Engenharia de Software & Automação*\n\nDesenvolvemos sistemas escaláveis, marketplaces, utilitários desktop de baixa latência e bots de automação empresarial.\n\n🌐 Conheça: https://elitehub.pro/',
        options: [
          { key: '1', label: '📊 Solicitar orçamento / projeto sob medida', nextStepId: 'step_orcamento_email' },
          { key: '2', label: '👤 Falar com especialista comercial', nextStepId: 'step_especialista' },
          { key: '0', label: 'Voltar ao Menu Principal', nextStepId: 'start' }
        ]
      },
      {
        id: 'step_orcamento_email',
        type: 'message',
        title: 'Coletar E-mail (Orçamento)',
        isInitial: false,
        message: '📊 *Ótimo!* Para enviarmos sua proposta comercial da *Elite Hub*, digite o seu *melhor e-mail*:',
        input: {
          enabled: true,
          variable: 'email',
          validation: 'email',
          errorMessage: 'Por favor, informe um e-mail válido (ex: nome@empresa.com).',
          nextStepId: 'step_orcamento_confirmado'
        },
        options: []
      },
      {
        id: 'step_orcamento_confirmado',
        type: 'message',
        title: 'Orçamento Confirmado',
        isInitial: false,
        isHandover: true,
        message: '✅ Perfeito, {nome}! Registramos seu e-mail *{email}*.\n---\nConte brevemente o que você precisa desenvolver que um especialista da *Elite Hub* já vai te responder por aqui!',
        options: [
          { key: '0', label: 'Voltar ao Menu Principal', nextStepId: 'start' }
        ]
      },
      {
        id: 'step_suporte',
        type: 'message',
        title: 'Suporte & Financeiro',
        isInitial: false,
        isHandover: true,
        keywords: ['suporte', 'erro', 'bug', 'boleto', 'pix', 'fatura', 'licenca', 'licença'],
        message: '🛠️ *Central de Suporte & Financeiro:*\n\nPara agilizar seu atendimento, informe:\n1. *Qual marca* (EliteTweaks, Elite Bio, Elite Coins ou Elite Hub)\n2. *Seu e-mail de cadastro ou número do pedido*\n3. *Como podemos ajudar*\n\nNossa equipe já foi acionada!',
        options: [
          { key: '0', label: 'Voltar ao Menu Principal', nextStepId: 'start' }
        ]
      },
      {
        id: 'step_especialista',
        type: 'message',
        title: 'Atendimento Humano',
        isInitial: false,
        isHandover: true,
        keywords: ['atendente', 'humano', 'especialista'],
        message: '👤 Um especialista da nossa equipe já vai assumir esta conversa em instantes. Pode adiantar sua dúvida por aqui!',
        options: [
          { key: '0', label: 'Cancelar e voltar ao menu', nextStepId: 'start' }
        ]
      }
    ]
  },
  geral: {
    name: '🏢 Atendimento Geral / SAC & Suporte',
    description: 'Dúvidas frequentes, planos/preços, 2ª via financeira e suporte humanizado.',
    steps: [
      {
        id: 'start',
        title: 'Menu Principal',
        isInitial: true,
        mediaUrl: '',
        message: '{saudacao}, {nome}! 👋 Seja bem-vindo(a) à nossa Central de Atendimento.\n\nEscolha o assunto desejado:',
        options: [
          { key: '1', label: '🚀 Planos, Preços e Contratações', nextStepId: 'step_planos' },
          { key: '2', label: '💳 Financeiro / 2ª Via e Pix', nextStepId: 'step_financeiro' },
          { key: '3', label: '❓ Dúvidas Frequentes', nextStepId: 'step_duvidas' },
          { key: '4', label: '👤 Falar com Atendente Humano', nextStepId: 'step_humano' }
        ]
      },
      {
        id: 'step_planos',
        title: 'Planos e Preços',
        isInitial: false,
        keywords: ['plano', 'planos', 'preco', 'preço', 'valor'],
        message: '🚀 *Nossos Planos:*\n- *Básico:* R$ 49/mês\n- *Profissional:* R$ 99/mês\n- *Enterprise:* Personalizado',
        options: [
          { key: '1', label: 'Contratar agora', nextStepId: 'step_humano' },
          { key: '0', label: 'Voltar ao Menu Principal', nextStepId: 'start' }
        ]
      },
      {
        id: 'step_financeiro',
        title: 'Financeiro',
        isInitial: false,
        isHandover: true,
        keywords: ['boleto', 'pix', 'fatura', 'financeiro', 'pagamento'],
        message: '💳 *Financeiro:* Gere sua 2ª via no portal do cliente ou aguarde um atendente.',
        options: [{ key: '0', label: 'Voltar ao Menu', nextStepId: 'start' }]
      },
      {
        id: 'step_duvidas',
        title: 'Dúvidas Frequentes',
        isInitial: false,
        message: '❓ *Ajuda e FAQ:* Acesse nossa Central de Conhecimento em https://ajuda.seusite.com',
        options: [
          { key: '1', label: 'Preciso de ajuda humana', nextStepId: 'step_humano' },
          { key: '0', label: 'Voltar ao Menu', nextStepId: 'start' }
        ]
      },
      {
        id: 'step_humano',
        title: 'Atendimento Humano',
        isInitial: false,
        isHandover: true,
        keywords: ['atendente', 'humano', 'suporte'],
        message: '👤 Um de nossos atendentes entrará na conversa em instantes.',
        options: [{ key: '0', label: 'Cancelar e voltar ao menu', nextStepId: 'start' }]
      }
    ]
  }
}

module.exports = TYPEBOT_TEMPLATES
