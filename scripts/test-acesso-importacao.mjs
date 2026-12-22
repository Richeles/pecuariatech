import assert from 'node:assert/strict';
import { acessoImportacaoFinanceira as acesso } from '../app/lib/financeiro/acesso-importacao.ts';
const plano = (nivel, origem = 'assinatura', extra = {}) => ({ativo:true,nivel,origem,beneficios:{all:nivel>=999,financeiro:nivel>=1,financeiro_profissional:nivel>=2,financeiro_ultra:nivel>=3,cfo:nivel>=3},...extra});
const casos = [
 ['Básico',plano(1),'essencial'], ['Profissional',plano(2),'avancado'], ['Ultra',plano(3),'avancado'], ['Empresarial',plano(4),'avancado'], ['Dominus',plano(5),'avancado'], ['Master',plano(999,'admin_master',{is_admin:true}),'avancado'],
 ['Cooperado Dominus vigente',plano(5,'patrocinio_cooperativa'),'avancado'], ['Gestor com Básico',plano(1,'assinatura',{gestor_cooperativa:true}),'essencial'], ['Gestor sem plano',{ativo:false,gestor_cooperativa:true},'bloqueado'], ['Gestor patrocinador não promove plano',plano(1,'assinatura',{gestor_cooperativa:true}),'essencial'],
 ['Trial básico',plano(1,'trial'),'essencial'],['Concessão profissional',plano(2,'concessao_gratuita'),'avancado'],['Expirado',{...plano(5),ativo:false},'bloqueado'],['RTV',{...plano(5),reason:'rtv_operational_access_denied'},'bloqueado'],['Sem sessão',null,'bloqueado'],['Falha de status',{...plano(5),degraded:true},'bloqueado'],['Benefícios ausentes',{ativo:true,is_admin:true},'bloqueado'],['Flags não booleanas',{ativo:true,beneficios:{financeiro:'true',financeiro_profissional:true}},'bloqueado'],['Nível sem benefício',{ativo:true,nivel:999,beneficios:{financeiro:false,financeiro_profissional:true}},'bloqueado'],
];
for (const [name,input,expected] of casos) assert.equal(acesso(input),expected,name);
console.log(`${casos.length} testes de plano e cooperativa aprovados.`);
