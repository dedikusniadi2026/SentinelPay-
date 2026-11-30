import {api} from '../../lib/api';

export interface APiHealth {
    status: "online";
}

export async function getApiHealth() : Promise<APiHealth> {
    await api.get("/health/ready");
    return {
        status: "online",
    };
}