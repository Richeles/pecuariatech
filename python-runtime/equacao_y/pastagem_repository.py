from supabase_client import supabase


async def obter_pastagem(user_id: str):
    """
    Lê a view operacional que agrega a pastagem e seus piquetes atuais.
    Lotação efetiva não é inferida a partir de cabeças por hectare:
    a view só deve fornecê-la quando houver medição operacional validada.
    """
    response = (
        supabase.table("vw_pastagem_operacional_resumo")
        .select("*")
        .eq("user_id", user_id)
        .execute()
    )

    if response.data:
        return response.data[0]
    return None
