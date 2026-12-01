export default {
  routes: [
    {method: 'POST', path: '/leads/submit', handler: 'lead.submit', config: {auth: false}},
  ],
};
